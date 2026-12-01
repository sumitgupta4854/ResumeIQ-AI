"""Structured multi-resume candidate screening for the Find Candidate feature.

Extracts truthful candidate details (name, contact info, skills, experience,
education, location) from resume text without inventing missing fields, scores
every resume against recruiter requirements, and shortlists the top N.
"""
import os
import re
from typing import List, Optional
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .candidate import (
    detect_degree,
    detect_education,
    detect_experience,
    detect_location,
    detect_role,
    estimate_experience_years,
    extract_skills,
    _filter_taxonomy,
)
from .matching import _clamp, _education_score, _experience_score, _location_score

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{3,4}\)?[\s\-.]?)\d{3,4}[\s\-.]?\d{3,4}")
_LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9\-_%]+/?", re.I)

_HEADER_NOISE = {
    "resume", "curriculum vitae", "cv", "profile", "summary", "objective",
    "contact", "personal details", "biodata", "bio-data", "page",
}


def extract_contact_details(text: str) -> dict:
    """Extract email, phone, and LinkedIn URL if present; never fabricate."""
    t = text or ""
    email_m = _EMAIL_RE.search(t)
    linkedin_m = _LINKEDIN_RE.search(t)

    phone = None
    for pm in _PHONE_RE.finditer(t):
        digits = re.sub(r"\D", "", pm.group(0))
        if 10 <= len(digits) <= 15:
            phone = pm.group(0).strip()
            break

    return {
        "email": email_m.group(0) if email_m else None,
        "phone": phone,
        "linkedin": linkedin_m.group(0) if linkedin_m else None,
    }


def extract_candidate_name(text: str, filename: str = "") -> str:
    """Extract candidate name from top resume lines, or fall back to filename."""
    lines = [ln.strip() for ln in (text or "").splitlines() if ln.strip()]
    for line in lines[:8]:
        low = line.lower()
        if any(tok in low for tok in ("@", "http", "www.", "linkedin", "github", "phone", "email", "address")):
            continue
        if low.strip(":-• ") in _HEADER_NOISE:
            continue
        if re.search(r"\d{3,}", line):
            continue
        cleaned = re.sub(r"[^A-Za-z.\-' ]", " ", line).strip()
        cleaned = re.sub(r"\s+", " ", cleaned)
        words = cleaned.split()
        if 1 <= len(words) <= 4 and 2 <= len(cleaned) <= 48:
            # Avoid single generic words like "Developer" or "Summary"
            if len(words) == 1 and words[0].lower() in _HEADER_NOISE:
                continue
            return cleaned

    if filename:
        stem = os.path.splitext(os.path.basename(filename))[0]
        stem = re.sub(r"[_\-]+", " ", stem)
        stem = re.sub(r"\b(resume|cv|updated|final|pdf)\b", "", stem, flags=re.I)
        stem = re.sub(r"\s+", " ", stem).strip()
        if len(stem) >= 2:
            return stem.title()
    return "Candidate"


def _parse_required_skills(raw_skills: List[str], combined_text: str) -> List[str]:
    seen = {}
    for item in raw_skills or []:
        for part in re.split(r"[,;\n]+", str(item)):
            s = part.strip()
            if s and s.lower() not in seen:
                seen[s.lower()] = s
    extracted, _ = extract_skills(combined_text)
    for s in extracted:
        if s.lower() not in seen:
            seen[s.lower()] = s
    return list(seen.values())


def _build_strengths_and_weaknesses(
    req_title: str,
    req_exp: dict,
    req_edu: str,
    req_loc: str,
    matched_skills: List[str],
    missing_skills: List[str],
    exp_years: Optional[int],
    exp_note: str,
    edu_note: str,
    loc_note: str,
    cand_edu: str,
    cand_loc: str,
    content_score: int,
) -> tuple[List[str], List[str], str]:
    strengths: List[str] = []
    weaknesses: List[str] = []

    if matched_skills:
        shown = ", ".join(matched_skills[:6])
        extra = f" (+{len(matched_skills) - 6} more)" if len(matched_skills) > 6 else ""
        strengths.append(f"Matches required skills: {shown}{extra}.")
    if exp_years is not None:
        if exp_note == "meets requirement":
            strengths.append(f"Experience ({exp_years} yrs) aligns with {req_exp.get('raw') or 'role'} requirement.")
        elif exp_note == "above range":
            strengths.append(f"Brings {exp_years} yrs of experience (exceeds {req_exp.get('raw') or 'target'} range).")
    if edu_note in ("meets requirement", "exceeds requirement") and cand_edu:
        strengths.append(f"Holds {cand_edu} qualification.")
    if loc_note == "match" and cand_loc:
        strengths.append(f"Located in preferred area ({cand_loc}).")
    elif loc_note == "remote-friendly":
        strengths.append("Compatible with remote work preference.")
    if content_score >= 45 and len(strengths) < 3:
        strengths.append("Strong overall role and domain alignment in resume text.")

    if not strengths:
        strengths.append("Relevant background extracted from resume.")

    if missing_skills:
        shown_m = ", ".join(missing_skills[:5])
        extra_m = f" (+{len(missing_skills) - 5} more)" if len(missing_skills) > 5 else ""
        weaknesses.append(f"Missing required skills: {shown_m}{extra_m}.")
    if exp_years is None and req_exp.get("raw"):
        weaknesses.append("Total years of experience could not be determined from resume.")
    elif exp_note == "below requirement":
        weaknesses.append(f"Experience ({exp_years} yrs) is below requested {req_exp.get('raw')}.")
    if edu_note == "below requirement" and req_edu:
        weaknesses.append(f"Education ({cand_edu or 'Not stated'}) is below {req_edu}.")
    if loc_note == "different" and req_loc:
        weaknesses.append(f"Location ({cand_loc or 'Not stated'}) differs from preferred {req_loc}.")

    if not weaknesses:
        weaknesses.append("No major gaps identified against the stated criteria.")

    reason_parts = []
    if matched_skills:
        reason_parts.append(f"Matched {len(matched_skills)} of {len(matched_skills) + len(missing_skills)} key skills ({', '.join(matched_skills[:4])})")
    elif content_score >= 30:
        reason_parts.append("Relevant domain keywords found in resume")
    if exp_years is not None:
        reason_parts.append(f"{exp_years} yrs experience")
    if req_title:
        reason_parts.append(f"for {req_title}")
    selection_reason = "; ".join(reason_parts).strip()
    if selection_reason:
        selection_reason += "."
    else:
        selection_reason = "Ranked based on overall text relevance and extracted profile criteria."

    return strengths[:4], weaknesses[:3], selection_reason


def screen_candidates(
    job_title: str,
    required_skills: List[str],
    required_experience: str,
    education: str,
    preferred_location: str,
    additional_requirements: str,
    candidates_required: int,
    resumes: List[dict],
) -> dict:
    """Screen and rank uploaded resumes against structured recruiter criteria."""
    combined_req_text = " ".join(
        part for part in [
            job_title,
            " ".join(required_skills or []),
            required_experience,
            education,
            preferred_location,
            additional_requirements,
        ]
        if part
    ).strip()

    req_skills = _parse_required_skills(required_skills, f"{job_title} {additional_requirements}")
    req_exp = detect_experience(required_experience or additional_requirements)
    req_edu = detect_education(education) or education.strip()
    req_loc = detect_location(preferred_location) or preferred_location.strip()
    req_role = job_title.strip() or detect_role(combined_req_text)

    req_set = {s.lower() for s in req_skills}
    req_map = {s.lower(): s for s in req_skills}

    similarities = [0.0] * len(resumes)
    if resumes and combined_req_text:
        all_texts = [combined_req_text] + [r.get("text", "") for r in resumes]
        try:
            vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=3000)
            tfidf_matrix = vec.fit_transform(all_texts)
            similarities = cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:]).flatten().tolist()
        except Exception:
            similarities = [0.0] * len(resumes)

    scored = []
    for i, resume in enumerate(resumes):
        text = resume.get("text", "")
        filename = resume.get("filename", "")
        cand_skills, cand_by_cat = _filter_taxonomy(text)
        cand_set = {s.lower() for s in cand_skills}

        matched_keys = req_set & cand_set
        missing_keys = req_set - cand_set
        matched_skills = sorted(req_map[k] for k in matched_keys)
        missing_skills = sorted(req_map[k] for k in missing_keys)

        content_score = _clamp(similarities[i] * 100)
        if req_set:
            skills_score = _clamp(100 * len(matched_keys) / len(req_set))
        else:
            skills_score = content_score

        exp_years = estimate_experience_years(text)
        cand_edu = detect_education(text)
        cand_degree = detect_degree(text)
        cand_loc = detect_location(text)
        cand_title = detect_role(text)

        exp_score, exp_note = _experience_score(req_exp, exp_years)
        edu_score, edu_note = _education_score(req_edu, cand_edu)
        loc_score, loc_note = _location_score(req_loc, cand_loc)

        overall = _clamp(
            skills_score * 0.45
            + exp_score * 0.20
            + content_score * 0.15
            + edu_score * 0.10
            + loc_score * 0.10
        )

        strengths, weaknesses, selection_reason = _build_strengths_and_weaknesses(
            req_role,
            req_exp,
            req_edu,
            req_loc,
            matched_skills,
            missing_skills,
            exp_years,
            exp_note,
            edu_note,
            loc_note,
            cand_degree or cand_edu,
            cand_loc,
            content_score,
        )

        scored.append({
            "id": resume.get("id"),
            "filename": filename,
            "name": extract_candidate_name(text, filename),
            "contact": extract_contact_details(text),
            "job_title": cand_title or None,
            "experience_years": exp_years,
            "skills": cand_skills,
            "skills_by_category": cand_by_cat,
            "education": cand_degree or cand_edu or None,
            "education_level": cand_edu or None,
            "location": cand_loc or None,
            "match_score": overall,
            "breakdown": {
                "skills": skills_score,
                "experience": exp_score,
                "education": edu_score,
                "location": loc_score,
                "content": content_score,
            },
            "notes": {
                "experience": exp_note,
                "education": edu_note,
                "location": loc_note,
            },
            "matched_skills": matched_skills,
            "missing_skills": missing_skills,
            "strengths": strengths,
            "weaknesses": weaknesses,
            "selection_reason": selection_reason,
        })

    scored.sort(
        key=lambda c: (c["match_score"], len(c["matched_skills"]), c["experience_years"] or 0),
        reverse=True,
    )

    limit = max(1, min(int(candidates_required or 5), len(scored))) if scored else 0
    top_candidates = []
    for idx, item in enumerate(scored[:limit], start=1):
        item["rank"] = idx
        top_candidates.append(item)

    return {
        "requirements": {
            "job_title": req_role,
            "skills": req_skills,
            "experience": req_exp,
            "education": req_edu,
            "location": req_loc,
            "candidates_required": candidates_required,
        },
        "total_analyzed": len(resumes),
        "returned_count": len(top_candidates),
        "candidates": top_candidates,
        "method": "Structured requirement matching + TF-IDF cosine + weighted skill/experience/education/location ranking",
    }

