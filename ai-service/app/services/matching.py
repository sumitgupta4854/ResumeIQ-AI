import re
from typing import List
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from .skills import find_skills, keywords
from .candidate import (
    analyze_requirements,
    extract_profile,
    EDUCATION_ORDER,
    detect_experience,
    detect_education,
    detect_degree,
    estimate_experience_years,
)

_MANDATORY_RE = re.compile(r"\b(required|must\s+have|mandatory|essential|minimum\s+qualification|minimum\s+requirement)\b", re.I)
_PREFERRED_RE = re.compile(r"\b(preferred|nice\s+to\s+have|good\s+to\s+have|bonus|plus|desired|advantageous)\b", re.I)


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


def match_job(resume_text: str, job_description: str):
    r_skills, _ = find_skills(resume_text)
    j_skills, _ = find_skills(job_description)
    rset, jset = set(s.lower() for s in r_skills), set(s.lower() for s in j_skills)
    jmap = {s.lower(): s for s in j_skills}
    matched = sorted(jmap[k] for k in (rset & jset))
    missing = sorted(jmap[k] for k in (jset - rset))

    # Mandatory vs Preferred skills strictly extracted from JD clauses
    mand_text, pref_text = _split_jd_clauses(job_description)
    mand_skills_raw, _ = find_skills(mand_text)
    pref_skills_raw, _ = find_skills(pref_text)
    mand_set = {s.lower() for s in mand_skills_raw} if mand_skills_raw else set(jset)
    pref_set = {s.lower() for s in pref_skills_raw} - mand_set

    mandatory_satisfied = sorted(jmap.get(k, k) for k in (mand_set & rset))
    mandatory_missing = sorted(jmap.get(k, k) for k in (mand_set - rset))
    preferred_matched = sorted(jmap.get(k, k) for k in (pref_set & rset))
    preferred_missing = sorted(jmap.get(k, k) for k in (pref_set - rset))

    # Experience & Education strictly from JD (never invent absent criteria)
    jd_exp = detect_experience(job_description)
    cand_exp = estimate_experience_years(resume_text)
    exp_score, exp_status = _experience_score(jd_exp, cand_exp)

    jd_edu = detect_education(job_description)
    cand_edu = detect_education(resume_text)
    cand_degree = detect_degree(resume_text)
    edu_score, edu_status = _education_score(jd_edu, cand_edu)

    try:
        vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=2000)
        m = vec.fit_transform([resume_text or "", job_description or ""])
        cos = float(cosine_similarity(m[0], m[1])[0][0])
    except Exception:
        cos = 0.0

    skill_ratio = (len(matched) / max(1, len(jset))) if jset else cos
    score = round(max(0, min(100, cos * 60 + skill_ratio * 40)))

    # Eligibility score weights only criteria present in the JD
    elig_parts = []
    if mand_set:
        mand_ratio = len(mandatory_satisfied) / len(mand_set)
        elig_parts.append((mand_ratio * 100, 0.50))
    else:
        elig_parts.append((cos * 100, 0.50))

    if jd_exp.get("min") is not None or jd_exp.get("max") is not None:
        elig_parts.append((exp_score, 0.25))
    if jd_edu:
        elig_parts.append((edu_score, 0.15))
    if pref_set:
        pref_ratio = len(preferred_matched) / len(pref_set)
        elig_parts.append((pref_ratio * 100, 0.10))
    else:
        elig_parts.append((cos * 100, 0.10))

    total_w = sum(w for _, w in elig_parts) or 1.0
    eligibility_score = round(max(0, min(100, sum(val * w for val, w in elig_parts) / total_w)))

    if eligibility_score >= 80 and len(mandatory_missing) == 0:
        verdict = "Highly Eligible"
    elif eligibility_score >= 60:
        verdict = "Eligible"
    elif eligibility_score >= 40:
        verdict = "Partially Eligible"
    else:
        verdict = "Not Eligible"

    exp_summary = {
        "required": jd_exp.get("raw") or "Not specified in JD",
        "candidate": f"{cand_exp} years" if cand_exp is not None else "Not stated in resume",
        "status": exp_status,
        "score": exp_score,
    }
    edu_summary = {
        "required": jd_edu or "Not specified in JD",
        "candidate": cand_degree or cand_edu or "Not stated in resume",
        "status": edu_status,
        "score": edu_score,
    }

    explain_bits = [
        f"Overall match is {score}% and eligibility is {eligibility_score}% ({verdict})."
    ]
    if jset:
        explain_bits.append(f"Matched {len(matched)} of {len(jset)} JD skills.")
    if mand_set and mandatory_missing:
        explain_bits.append(f"Missing {len(mandatory_missing)} mandatory requirement(s): {', '.join(mandatory_missing[:4])}.")
    if jd_exp.get("raw"):
        explain_bits.append(f"Experience: {exp_summary['candidate']} vs {exp_summary['required']} ({exp_status}).")
    if jd_edu:
        explain_bits.append(f"Education: {edu_summary['candidate']} vs {edu_summary['required']} ({edu_status}).")
    score_explanation = " ".join(explain_bits)

    jd_keys = keywords(job_description, 30)
    rl = (resume_text or "").lower()
    missing_kw = [k for k in jd_keys if k.lower() not in rl][:15]
    recs = []
    for s in mandatory_missing[:4]:
        recs.append(f"Address mandatory requirement '{s}' with truthful project or work evidence if you have it.")
    for s in missing[:4]:
        if s not in mandatory_missing:
            recs.append(f"Add truthful evidence for '{s}' if you have it (project/work), else learn it — do not invent experience.")
    for k in missing_kw[:4]:
        recs.append(f"Mirror keyword '{k}' naturally in summary or bullets where truthful.")
    recs.append("Quantify 2-3 bullets with JD-relevant outcomes.")
    if not recs:
        recs = ["Strong alignment — tailor summary to mirror role title and top 3 JD skills."]

    return {
        "match_score": score,
        "eligibility_score": eligibility_score,
        "verdict": verdict,
        "score_explanation": score_explanation,
        "cosine_similarity": round(cos, 3),
        "skill_overlap_ratio": round(skill_ratio, 3),
        "matched_skills": matched,
        "missing_skills": missing,
        "mandatory_satisfied": mandatory_satisfied,
        "mandatory_missing": mandatory_missing,
        "preferred_matched": preferred_matched,
        "preferred_missing": preferred_missing,
        "experience_match": exp_summary,
        "education_match": edu_summary,
        "missing_keywords": missing_kw,
        "recommendations": recs,
        "method": "TF-IDF cosine + JD-strict skill, mandatory/preferred, experience, and education evaluation",
        "priority_skills": missing[:8],
    }

def _clamp(value, low=0, high=100):
    return max(low, min(high, int(round(value))))


def _experience_score(req_exp: dict, candidate_years):
    """Compare required experience band with the candidate's estimated years."""
    if req_exp.get("min") is None and req_exp.get("max") is None:
        return 100, "not specified"
    if candidate_years is None:
        return 50, "unknown"
    lo = req_exp.get("min") or 0
    hi = req_exp.get("max")
    if hi is None:
        if candidate_years >= lo:
            return 100, "meets"
        return _clamp(100 - (lo - candidate_years) * 25), "below"
    if lo <= candidate_years <= hi:
        return 100, "within range"
    if candidate_years > hi:
        return _clamp(max(70, 100 - (candidate_years - hi) * 8)), "above range"
    return _clamp(100 - (lo - candidate_years) * 30), "below"


def _education_score(req_education: str, candidate_education: str):
    if not req_education:
        return 100, "not specified"
    if not candidate_education:
        return 50, "unknown"
    try:
        req_idx = EDUCATION_ORDER.index(req_education)
        cand_idx = EDUCATION_ORDER.index(candidate_education)
    except ValueError:
        return 70, "unknown"
    if cand_idx >= req_idx:
        return 100, "meets"
    return _clamp(max(20, 100 - (req_idx - cand_idx) * 35)), "below"


def _location_score(req_location: str, candidate_location: str):
    if not req_location:
        return 100, "not specified"
    if not candidate_location:
        return 50, "unknown"
    req_l, cand_l = req_location.lower(), candidate_location.lower()
    if req_l == cand_l or req_l in cand_l or cand_l in req_l:
        return 100, "match"
    if "remote" in req_l or "remote" in cand_l or "anywhere" in req_l:
        return 85, "remote-friendly"
    return 40, "different"


# Weighting for the composite, explainable match score (sums to 1.0).
WEIGHTS = {"skills": 0.40, "content": 0.20, "experience": 0.20, "education": 0.10, "location": 0.10}


def match_candidates(requirements: str, resumes: List[dict]):
    """Analyse the recruiter's requirements then rank every candidate resume.

    Returns ``{"requirements": {...}, "candidates": [...]}`` where each candidate carries
    the extracted profile, matched/missing skills and a transparent score breakdown.
    """
    req = analyze_requirements(requirements)
    req_skills = req["skills"]
    req_set = set(s.lower() for s in req_skills)
    req_map = {s.lower(): s for s in req_skills}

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
        cand_set = set(s.lower() for s in profile["skills"])

        matched_keys = req_set & cand_set
        missing_keys = req_set - cand_set
        matched_skills = sorted(req_map[k] for k in matched_keys)
        missing_skills = sorted(req_map[k] for k in missing_keys)

        content_score = _clamp(similarities[i] * 100)
        if req_set:
            skills_score = _clamp(100 * len(matched_keys) / len(req_set))
        else:
            skills_score = content_score

        exp_score, exp_note = _experience_score(req["experience"], profile["experience_years"])
        edu_score, edu_note = _education_score(req["education"], profile["education"])
        loc_score, loc_note = _location_score(req["location"], profile["location"])

        overall = _clamp(
            skills_score * WEIGHTS["skills"]
            + content_score * WEIGHTS["content"]
            + exp_score * WEIGHTS["experience"]
            + edu_score * WEIGHTS["education"]
            + loc_score * WEIGHTS["location"]
        )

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
        "method": "Rule-based requirement extraction + TF-IDF cosine + weighted skill/experience/education/location fit (explainable, not hiring probability)",
    }
