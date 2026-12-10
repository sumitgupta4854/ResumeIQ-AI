import logging
import re
from typing import List
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .skills import canonicalize_skill, deduplicate_keywords, find_skills, format_skill_label, keywords
from .candidate import (
    analyze_requirements,
    extract_profile,
    extract_skills,
    EDUCATION_ORDER,
    detect_education,
    detect_degree,
    detect_experience,
    detect_role,
)
from .scoring_engine import (
    clamp_score,
    compute_resume_quality,
    compute_text_alignment,
    extract_work_experience,
    parse_resume_sections,
    score_education_fit,
    score_experience_fit,
    score_location_fit,
)

_MANDATORY_RE = re.compile(r"\b(required|must\s+have|mandatory|essential|minimum\s+qualification|minimum\s+requirement)\b", re.I)
_PREFERRED_RE = re.compile(r"\b(preferred|nice\s+to\s+have|good\s+to\s+have|bonus|plus|desired|advantageous)\b", re.I)

logger = logging.getLogger("resumeiq.matching")


def _clamp(value, low=0, high=100):
    return clamp_score(value, low=low, high=high)


def _experience_score(req_exp: dict, candidate_years, exp_info=None):
    score, note = score_experience_fit(req_exp, candidate_years, exp_info=exp_info)
    return (100 if score is None else score), note


def _education_score(req_education: str, candidate_education: str):
    score, note = score_education_fit(req_education, candidate_education)
    return (100 if score is None else score), note


def _location_score(req_location: str, candidate_location: str):
    score, note = score_location_fit(req_location, candidate_location)
    return (100 if score is None else score), note


def _split_jd_clauses(job_description: str):
    mandatory_parts, preferred_parts = [], []
    for raw_line in re.split(r"[\n.;]+", job_description or ""):
        line = raw_line.strip()
        if not line:
            continue
        if _PREFERRED_RE.search(line):
            preferred_parts.append(line)
        elif _MANDATORY_RE.search(line):
            mandatory_parts.append(line)
    return " ".join(mandatory_parts), " ".join(preferred_parts)


def _weighted_average(items):
    active = [(val, w) for val, w in items if val is not None and w > 0]
    if not active:
        return 0
    total_w = sum(w for _, w in active)
    return clamp_score(sum(val * w for val, w in active) / total_w)


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _extract_unified_skills(text: str):
    """Combine taxonomy skills + dynamic phrase skills with normalized canonical keys."""
    tax_skills, _ = find_skills(text)
    dyn_skills, _ = extract_skills(text)
    merged = {}
    for s in list(tax_skills) + list(dyn_skills):
        canon = canonicalize_skill(s)
        if not canon or len(canon) < 2:
            continue
        if canon not in merged:
            merged[canon] = format_skill_label(canon)
    return merged


def _rank_skills_by_jd_importance(skill_keys: set[str], label_map: dict[str, str], job_description: str, mand_set: set[str]) -> list[str]:
    """Order skills by JD importance: mandatory clause > frequency > earlier mention > alphabetical."""
    low_jd = _normalize_text(job_description)

    def _priority(key: str):
        is_mand = 1 if key in mand_set else 0
        freq = len(re.findall(r"(?<![a-z0-9+#.])" + re.escape(key) + r"(?![a-z0-9+#])", low_jd))
        pos = low_jd.find(key)
        early = -pos if pos >= 0 else -100000
        return (-is_mand, -freq, -early, label_map[key].lower())

    return [label_map[k] for k in sorted(skill_keys, key=_priority)]


def match_job(resume_text: str, job_description: str):
    clean_resume = (resume_text or "").strip()
    clean_jd = (job_description or "").strip()
    if len(clean_resume) < 50 or len(clean_resume.split()) < 8:
        logger.warning("match_job rejected empty or insufficient resume text (chars=%d)", len(clean_resume))
        raise ValueError("Resume text is empty or unreadable. Please re-upload a valid resume.")
    if len(clean_jd) < 10 or len(clean_jd.split()) < 2:
        logger.warning("match_job rejected invalid job description (chars=%d)", len(clean_jd))
        raise ValueError("Job description is too short or invalid. Please provide clearer role requirements.")

    r_map = _extract_unified_skills(clean_resume)
    j_map = _extract_unified_skills(clean_jd)
    rset = set(r_map.keys())
    jset = set(j_map.keys())

    mand_text, pref_text = _split_jd_clauses(clean_jd)
    mand_map = _extract_unified_skills(mand_text) if mand_text else {}
    pref_map = _extract_unified_skills(pref_text) if pref_text else {}
    mand_set = set(mand_map.keys()) if mand_map else set(jset)
    pref_set = set(pref_map.keys()) - mand_set

    matched_keys = rset & jset
    missing_keys = jset - rset
    matched = _rank_skills_by_jd_importance(matched_keys, j_map, clean_jd, mand_set)
    missing = _rank_skills_by_jd_importance(missing_keys, j_map, clean_jd, mand_set)

    mandatory_satisfied = _rank_skills_by_jd_importance(mand_set & rset, {**j_map, **mand_map}, clean_jd, mand_set)
    mandatory_missing = _rank_skills_by_jd_importance(mand_set - rset, {**j_map, **mand_map}, clean_jd, mand_set)
    preferred_matched = sorted({**j_map, **pref_map}.get(k, format_skill_label(k)) for k in (pref_set & rset))
    preferred_missing = sorted({**j_map, **pref_map}.get(k, format_skill_label(k)) for k in (pref_set - rset))

    logger.debug("match_job skills: resume=%d jd=%d matched=%d missing=%d", len(rset), len(jset), len(matched), len(missing))

    _, bodies = parse_resume_sections(resume_text)
    exp_info = extract_work_experience(resume_text, bodies)
    cand_exp = exp_info["years"]
    jd_exp = detect_experience(job_description)
    exp_score_opt, exp_status = score_experience_fit(jd_exp, cand_exp, exp_info=exp_info)
    exp_score_display = 100 if exp_score_opt is None else exp_score_opt

    jd_edu = detect_education(job_description)
    cand_edu = detect_education(resume_text)
    cand_degree = detect_degree(resume_text)
    edu_score_opt, edu_status = score_education_fit(jd_edu, cand_edu)
    edu_score_display = 100 if edu_score_opt is None else edu_score_opt

    jd_role = detect_role(job_description)
    cand_role = detect_role(resume_text)
    content_score, cos = compute_text_alignment(
        resume_text,
        job_description,
        target_role=jd_role,
        resume_role=cand_role,
    )

    ats_quality = compute_resume_quality(
        resume_text,
        cand_edu=cand_edu,
        cand_degree=cand_degree,
        detected_role=cand_role,
    )["category_scores"]["ats_readability"]

    if jset:
        if mand_set and pref_set:
            mand_pct = (len(mandatory_satisfied) / len(mand_set)) * 100.0
            pref_pct = (len(preferred_matched) / len(pref_set)) * 100.0
            skills_score = clamp_score(mand_pct * 0.75 + pref_pct * 0.25)
        else:
            skills_score = clamp_score((len(matched) / len(jset)) * 100.0)
        skill_ratio = len(matched) / len(jset)
    else:
        skills_score = None
        skill_ratio = cos

    # Genuine dynamic-weight match score across the full 0-100 range:
    # absent JD criteria do NOT award free points.
    score = _weighted_average([
        (skills_score, 0.44 if skills_score is not None else 0.0),
        (content_score, 0.28),
        (exp_score_opt, 0.14 if exp_score_opt is not None else 0.0),
        (edu_score_opt, 0.07 if edu_score_opt is not None else 0.0),
        (ats_quality, 0.07),
    ])

    # Eligibility focuses strictly on hard/stated JD requirements without unearned filler.
    elig_parts = []
    if mand_set:
        elig_parts.append(((len(mandatory_satisfied) / len(mand_set)) * 100.0, 0.50))
    else:
        elig_parts.append((content_score, 0.50))
    if exp_score_opt is not None:
        elig_parts.append((exp_score_opt, 0.25))
    if edu_score_opt is not None:
        elig_parts.append((edu_score_opt, 0.15))
    if pref_set:
        elig_parts.append(((len(preferred_matched) / len(pref_set)) * 100.0, 0.10))
    elif not mand_set:
        elig_parts.append((content_score, 0.15))

    eligibility_score = _weighted_average(elig_parts)

    if eligibility_score >= 80 and len(mandatory_missing) == 0:
        verdict = "Highly Eligible"
    elif eligibility_score >= 60:
        verdict = "Eligible"
    elif eligibility_score >= 40:
        verdict = "Partially Eligible"
    else:
        verdict = "Not Eligible"

    if cand_exp is not None:
        cand_exp_text = f"{cand_exp} years"
    elif exp_info.get("is_fresher"):
        cand_exp_text = "Fresher / entry-level" + (" (with internship)" if exp_info.get("has_internship") else "")
    else:
        cand_exp_text = "Not stated in resume"

    exp_summary = {
        "required": jd_exp.get("raw") or "Not specified in JD",
        "candidate": cand_exp_text,
        "status": exp_status,
        "score": exp_score_display if exp_score_opt is not None else None,
    }
    edu_summary = {
        "required": jd_edu or "Not specified in JD",
        "candidate": cand_degree or cand_edu or "Not stated in resume",
        "status": edu_status,
        "score": edu_score_display if edu_score_opt is not None else None,
    }

    explain_bits = [
        f"Overall JD match is {score}% and eligibility is {eligibility_score}% ({verdict})."
    ]
    if jset:
        explain_bits.append(f"Matched {len(matched)} of {len(jset)} JD skills.")
    if mand_set and mandatory_missing:
        explain_bits.append(f"Missing {len(mandatory_missing)} mandatory skill(s): {', '.join(mandatory_missing[:4])}.")
    if jd_exp.get("raw"):
        explain_bits.append(f"Experience: {cand_exp_text} vs {jd_exp.get('raw')} ({exp_status}).")
    if jd_edu:
        explain_bits.append(f"Education: {edu_summary['candidate']} vs {jd_edu} ({edu_status}).")
    explain_bits.append("Diagnostic alignment score only — not a guarantee of shortlisting or hiring.")
    score_explanation = " ".join(explain_bits)

    jd_keys = keywords(clean_jd, 30)
    rl = _normalize_text(clean_resume)
    raw_missing_kw = [k for k in jd_keys if k.lower() not in rl]
    missing_kw = deduplicate_keywords(raw_missing_kw, limit=15)

    strengths = []
    if matched:
        strengths.append(f"Matches {len(matched)} JD skills: {', '.join(matched[:6])}{'...' if len(matched) > 6 else ''}.")
    if exp_score_opt is not None and exp_score_opt >= 80:
        strengths.append(f"Experience aligns well ({cand_exp_text} vs {exp_summary['required']}).")
    if edu_score_opt is not None and edu_score_opt >= 80:
        strengths.append(f"Meets educational requirement ({edu_summary['candidate']}).")
    if content_score >= 60:
        strengths.append(f"Strong role & keyword alignment ({content_score}%).")

    weaknesses = []
    if mandatory_missing:
        weaknesses.append(f"Missing mandatory JD skills: {', '.join(mandatory_missing[:5])}.")
    elif missing:
        weaknesses.append(f"Missing JD skills: {', '.join(missing[:5])}.")
    if exp_score_opt is not None and exp_score_opt < 60:
        weaknesses.append(f"Experience gap ({cand_exp_text} vs requested {exp_summary['required']}).")
    if edu_score_opt is not None and edu_score_opt < 60:
        weaknesses.append(f"Education mismatch ({edu_summary['candidate']} vs requested {jd_edu}).")
    if ats_quality < 65:
        weaknesses.append(f"ATS formatting/parseability is moderate ({ats_quality}/100); tighten contact & headings.")

    recs = []
    for s in mandatory_missing[:4]:
        recs.append(f"Address mandatory requirement '{s}' with truthful project or work evidence if you have it.")
    for s in missing[:4]:
        if s not in mandatory_missing:
            recs.append(f"Add truthful evidence for '{s}' if you have it (project/work), else build a proof project — do not fabricate.")
    for k in missing_kw[:4]:
        recs.append(f"Mirror keyword '{k}' naturally in summary or bullets where accurate.")
    recs.append("Quantify 2-3 bullets with JD-relevant outcomes.")

    breakdown = {
        "skills": skills_score,
        "content": content_score,
        "experience": exp_score_opt,
        "education": edu_score_opt,
        "ats_compatibility": ats_quality,
    }

    return {
        "match_score": score,
        "eligibility_score": eligibility_score,
        "verdict": verdict,
        "score_explanation": score_explanation,
        "breakdown": breakdown,
        "strengths": strengths or ["Relevant baseline qualifications present; tailor bullets closely to JD."],
        "weaknesses": weaknesses or ["No major gaps detected against explicit JD criteria."],
        "cosine_similarity": cos,
        "skill_overlap_ratio": round(skill_ratio, 3),
        "matched_skills": matched,
        "missing_skills": missing,
        "jd_skills_count": len(jset),
        "has_jd_skills": len(jset) > 0,
        "mandatory_satisfied": mandatory_satisfied,
        "mandatory_missing": mandatory_missing,
        "preferred_matched": preferred_matched,
        "preferred_missing": preferred_missing,
        "experience_match": exp_summary,
        "education_match": edu_summary,
        "missing_keywords": missing_kw,
        "recommendations": recs,
        "disclaimer": "Alignment score only — not a guaranteed hiring outcome or probability.",
        "method": "Shared deterministic ATS engine + TF-IDF + JD-strict mandatory/preferred, experience, education & ATS evaluation",
        "priority_skills": missing[:8],
    }


def match_candidates(requirements: str, resumes: List[dict]):
    """Analyse the recruiter's requirements then rank every candidate resume cleanly on 0-100."""
    req = analyze_requirements(requirements)
    req_skills = req["skills"]
    req_set = {canonicalize_skill(s) for s in req_skills}
    req_map = {canonicalize_skill(s): s for s in req_skills}

    similarities = [0.0] * len(resumes)
    if resumes:
        all_texts = [requirements] + [r.get("text", "") for r in resumes]
        try:
            vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=3000)
            tfidf_matrix = vec.fit_transform(all_texts)
            similarities = cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:]).flatten().tolist()
        except Exception:
            similarities = [0.0] * len(resumes)

    results = []
    for i, resume in enumerate(resumes):
        text = resume.get("text", "")
        profile = extract_profile(text)
        _, bodies = parse_resume_sections(text)
        exp_info = extract_work_experience(text, bodies)
        cand_set = {canonicalize_skill(s) for s in profile["skills"]}

        matched_keys = req_set & cand_set
        missing_keys = req_set - cand_set
        matched_skills = sorted(req_map[k] for k in matched_keys)
        missing_skills = sorted(req_map[k] for k in missing_keys)

        content_score, _ = compute_text_alignment(
            text,
            requirements,
            target_role=req.get("job_role", ""),
            resume_role=profile.get("job_title", ""),
            raw_cos=float(similarities[i]),
        )
        skills_score = clamp_score(100.0 * len(matched_keys) / len(req_set)) if req_set else None

        exp_score, exp_note = score_experience_fit(req["experience"], profile["experience_years"], exp_info=exp_info)
        edu_score, edu_note = score_education_fit(req["education"], profile["education"])
        loc_score, loc_note = score_location_fit(req["location"], profile["location"])

        overall = _weighted_average([
            (skills_score, 0.45 if skills_score is not None else 0.0),
            (content_score, 0.25),
            (exp_score, 0.15 if exp_score is not None else 0.0),
            (edu_score, 0.08 if edu_score is not None else 0.0),
            (loc_score, 0.07 if loc_score is not None else 0.0),
        ])

        results.append({
            "id": resume.get("id"),
            "user_id": resume.get("user_id"),
            "match_score": overall,
            "breakdown": {
                "skills": skills_score,
                "content": content_score,
                "experience": exp_score,
                "education": edu_score,
                "location": loc_score,
            },
            "notes": {"experience": exp_note, "education": edu_note, "location": loc_note},
            "matched_skills": matched_skills,
            "missing_skills": missing_skills,
            "skill_overlap_ratio": round(len(matched_keys) / max(1, len(req_set)), 3) if req_set else 0.0,
            "profile": profile,
        })

    results.sort(key=lambda x: x["match_score"], reverse=True)
    return {
        "requirements": req,
        "candidates": results,
        "method": "Shared deterministic ATS engine + TF-IDF + dynamic criteria weighting (diagnostic ranking, not hiring probability)",
    }
