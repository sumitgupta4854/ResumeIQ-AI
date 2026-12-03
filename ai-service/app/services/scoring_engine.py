"""Shared deterministic ATS & fit scoring engine for ResumeIQ AI.

Powers Resume Analyzer, ATS Analysis, Job Match, and Candidate Screening from a single
set of deterministic parsing and scoring primitives so identical inputs always produce
consistent 0-100 scores with transparent breakdowns and zero synthetic/random inflation.
"""
from datetime import date
import math
import re
from typing import Dict, List, Optional, Tuple

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .skills import (
    canonicalize_skill,
    count_action_verbs,
    find_skills,
    find_weak_phrases,
    keywords,
    tokenize,
)

EDUCATION_ORDER = ["High School", "Diploma", "Bachelor's", "Master's", "PhD"]

_SECTION_ALIASES: Dict[str, List[str]] = {
    "summary": [
        "summary", "professional summary", "career summary", "executive summary",
        "profile", "career objective", "objective", "about me", "overview",
    ],
    "experience": [
        "experience", "work experience", "professional experience", "employment",
        "employment history", "work history", "career history", "internships",
        "internship", "industrial training", "industry experience",
    ],
    "education": [
        "education", "academic background", "academic qualifications",
        "qualifications", "academics", "educational background",
    ],
    "skills": [
        "skills", "technical skills", "core skills", "key skills",
        "core competencies", "competencies", "tech stack", "technologies",
        "tools & technologies", "technical proficiency",
    ],
    "projects": [
        "projects", "key projects", "academic projects", "personal projects",
        "selected projects", "technical projects", "portfolio",
    ],
    "certifications": [
        "certifications", "certificates", "licenses", "licenses & certifications",
        "credentials", "training", "courses",
    ],
    "achievements": [
        "achievements", "awards", "honors", "accomplishments", "publications",
    ],
}

_EMAIL_RE = re.compile(r"[\w.%+\-]+@[\w.\-]+\.[a-z]{2,}", re.I)
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{3,4}\)?[\s\-.]?)\d{3,4}[\s\-.]?\d{3,4}")
_BULLET_RE = re.compile(r"^\s*(?:[•\-\*▪▸◦‣]|\d+[.)])\s+\S")
_METRIC_RE = re.compile(
    r"(?:\d+(?:\.\d+)?\s*(?:%|\+|x\b|k\b|m\b|ms\b|sec\b|hrs?\b|users?\b|clients?\b)"
    r"|[$₹€£]\s?\d[\d,.]*"
    r"|\b(?:reduced|increased|improved|grew|saved|boosted|cut|served|handled|managed)\b[^.\n]{0,35}\d+)",
    re.I,
)
_EDU_LINE_RE = re.compile(
    r"\b(university|college|institute|school|b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|bca|b\.?\s?com|"
    r"m\.?\s?tech|m\.?\s?sc|mba|mca|phd|bachelor|master|diploma|cgpa|gpa|high school|hsc|ssc|12th|10th)\b",
    re.I,
)
_FRESHER_CUE_RE = re.compile(
    r"\b(fresher|entry[- ]?level|recent graduate|new graduate|pursuing|final[- ]?year|undergraduate|intern\b|internship)\b",
    re.I,
)
_INTERN_RE = re.compile(r"\b(intern|internship|trainee|apprentice)\b", re.I)

_MONTH_MAP = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}


def clamp_score(value: float, low: int = 0, high: int = 100) -> int:
    return max(low, min(high, int(round(value))))


def _match_heading(line: str) -> Optional[str]:
    clean = re.sub(r"^[#*\-\s]+|[:\-–—\s]+$", "", (line or "").strip()).lower()
    clean = re.sub(r"\s+", " ", clean)
    if not clean or len(clean) > 44:
        return None
    for canon, aliases in _SECTION_ALIASES.items():
        if clean in aliases:
            return canon
    return None


def parse_resume_sections(text: str) -> Tuple[Dict[str, bool], Dict[str, str]]:
    """Split resume text into recognized canonical sections and bodies."""
    found = {k: False for k in _SECTION_ALIASES}
    bodies: Dict[str, List[str]] = {k: [] for k in _SECTION_ALIASES}
    bodies["header"] = []

    current = "header"
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        heading = _match_heading(line)
        if heading:
            found[heading] = True
            current = heading
            continue
        bodies.setdefault(current, []).append(line)

    # Also detect inline single-line section labels like "Skills: Python, SQL"
    for line in (text or "").splitlines():
        m = re.match(r"^\s*([A-Za-z &/]{3,32})\s*[:\-]\s+\S", line)
        if m:
            heading = _match_heading(m.group(1))
            if heading:
                found[heading] = True
                if not bodies[heading]:
                    bodies[heading].append(line.split(":", 1)[-1].strip())

    has_email = bool(_EMAIL_RE.search(text or ""))
    has_phone = False
    for pm in _PHONE_RE.finditer(text or ""):
        digits = re.sub(r"\D", "", pm.group(0))
        if 10 <= len(digits) <= 15:
            has_phone = True
            break
    found["contact"] = has_email or has_phone

    joined = {k: "\n".join(v) for k, v in bodies.items()}
    return found, joined


def _parse_ym(month_tok: Optional[str], year_tok: str, default_month: int) -> Tuple[int, int]:
    cur_year = max(2026, date.today().year)
    if year_tok.lower() in ("present", "current", "now"):
        return cur_year, 12
    year = int(year_tok)
    month = _MONTH_MAP.get((month_tok or "").lower(), default_month)
    return year, month


def extract_work_experience(text: str, section_bodies: Optional[Dict[str, str]] = None) -> dict:
    """Estimate actual work experience (years) while ignoring degree/college spans."""
    t = text or ""
    if section_bodies is None:
        _, section_bodies = parse_resume_sections(t)

    explicit_years = [
        float(x)
        for x in re.findall(
            r"(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s*(?:of\s*)?(?:experience|exp|work)\b",
            t,
            re.I,
        )
    ]

    # Inspect date spans inside experience section or non-education lines.
    exp_source = section_bodies.get("experience") or ""
    if not exp_source.strip():
        exp_lines = []
        in_edu = False
        for raw_ln in t.splitlines():
            ln = raw_ln.strip()
            h = _match_heading(ln)
            if h:
                in_edu = h in ("education", "certifications")
                continue
            if not in_edu and not _EDU_LINE_RE.search(ln):
                exp_lines.append(ln)
        exp_source = "\n".join(exp_lines)

    date_span_re = re.compile(
        r"(?:\b(" + "|".join(_MONTH_MAP.keys()) + r")\.?\s+)?\b(19\d{2}|20\d{2})\b"
        r"\s*(?:-|–|—|to|until)\s*"
        r"(?:(?:\b(" + "|".join(_MONTH_MAP.keys()) + r")\.?\s+)?\b(19\d{2}|20\d{2}|present|current|now)\b)",
        re.I,
    )

    intervals: List[Tuple[int, int, bool]] = []
    for ln in exp_source.splitlines():
        if _EDU_LINE_RE.search(ln):
            continue
        is_intern_line = bool(_INTERN_RE.search(ln))
        for m in date_span_re.finditer(ln):
            m1, y1, m2, y2 = m.groups()
            sy, sm = _parse_ym(m1, y1, 1)
            ey, em = _parse_ym(m2, y2, 12)
            start_idx = sy * 12 + (sm - 1)
            end_idx = ey * 12 + em
            if 1 <= end_idx - start_idx <= 45 * 12:
                intervals.append((start_idx, end_idx, is_intern_line))

    # Merge overlapping intervals so concurrent roles aren't double-counted.
    merged_full_months = 0
    merged_all_months = 0
    if intervals:
        sorted_all = sorted((s, e) for s, e, _ in intervals)
        cur_s, cur_e = sorted_all[0]
        for s, e in sorted_all[1:]:
            if s <= cur_e:
                cur_e = max(cur_e, e)
            else:
                merged_all_months += cur_e - cur_s
                cur_s, cur_e = s, e
        merged_all_months += cur_e - cur_s

        non_intern = sorted((s, e) for s, e, intern in intervals if not intern)
        if non_intern:
            cur_s, cur_e = non_intern[0]
            for s, e in non_intern[1:]:
                if s <= cur_e:
                    cur_e = max(cur_e, e)
                else:
                    merged_full_months += cur_e - cur_s
                    cur_s, cur_e = s, e
            merged_full_months += cur_e - cur_s

    years_from_spans = round(merged_all_months / 12.0, 1) if merged_all_months else None
    full_time_years = round(merged_full_months / 12.0, 1) if merged_full_months else 0.0

    best_years: Optional[float] = None
    if explicit_years:
        best_years = max(explicit_years)
    if years_from_spans is not None:
        best_years = max(best_years or 0.0, years_from_spans)

    if best_years is not None and best_years.is_integer():
        best_years_clean: Optional[float] = int(best_years)
    elif best_years is not None:
        best_years_clean = round(best_years, 1)
    else:
        best_years_clean = None

    has_internship = bool(_INTERN_RE.search(t))
    has_projects = bool(section_bodies.get("projects"))
    has_fresher_cue = bool(_FRESHER_CUE_RE.search(t))
    only_internships = bool(intervals) and full_time_years == 0.0

    is_fresher = (
        has_fresher_cue
        or only_internships
        or ((best_years or 0.0) <= 1.0 and not (explicit_years and max(explicit_years) >= 2))
    )

    return {
        "years": best_years_clean,
        "full_time_years": full_time_years,
        "has_internship": has_internship,
        "has_projects": has_projects,
        "is_fresher": is_fresher,
    }


def _education_details(text: str, section_bodies: Dict[str, str], cand_edu: str, cand_degree: str) -> dict:
    edu_block = section_bodies.get("education") or text or ""
    has_gpa = bool(re.search(r"\b(?:cgpa|gpa|percentage|marks)\b[:\s]*\d", edu_block, re.I))
    has_honors = bool(re.search(r"\b(honors|honours|distinction|dean'?s list|cum laude|first class|gold medal)\b", edu_block, re.I))
    has_grad_year = bool(re.search(r"\b(19\d{2}|20[0-3]\d)\b", edu_block))
    has_institution = bool(re.search(r"\b(university|institute|college|school|academy|iit|nit|mit|stanford)\b", edu_block, re.I))
    return {
        "level": cand_edu,
        "degree": cand_degree,
        "has_gpa": has_gpa,
        "has_honors": has_honors,
        "has_grad_year": has_grad_year,
        "has_institution": has_institution,
    }


def compute_resume_quality(text: str, cand_edu: str = "", cand_degree: str = "", detected_role: str = "") -> dict:
    """Evaluate overall resume quality & ATS compatibility on full deterministic 0-100 scale."""
    t = text or ""
    words = tokenize(t)
    wc = len(words)
    sections, bodies = parse_resume_sections(t)
    skills, by_cat = find_skills(t)
    kws = keywords(t, 35)
    exp_info = extract_work_experience(t, bodies)
    is_fresher = exp_info["is_fresher"]

    has_email = bool(_EMAIL_RE.search(t))
    has_phone = any(
        10 <= len(re.sub(r"\D", "", m.group(0))) <= 15
        for m in _PHONE_RE.finditer(t)
    )
    has_linkedin = "linkedin" in t.lower()
    has_github = "github" in t.lower()
    has_portfolio = bool(re.search(r"https?://", t, re.I))

    lines = [ln.strip() for ln in t.splitlines() if ln.strip()]
    bullets = sum(1 for ln in lines if _BULLET_RE.match(ln))
    numbers = len(_METRIC_RE.findall(t))
    verbs = count_action_verbs(t)
    weak = find_weak_phrases(t)
    sentences = [s.strip() for s in re.split(r"[.!?\n]+", t) if len(s.strip().split()) > 2]
    long_sentences = sum(1 for s in sentences if len(s.split()) > 28)

    # 1) Structure (0-100): sections + layout depth + bullet organization
    practical_section = bool(sections.get("experience")) or (is_fresher and (bool(sections.get("projects")) or exp_info["has_internship"]))
    core_sections_count = sum([
        bool(sections.get("contact")),
        practical_section,
        bool(sections.get("education")),
        bool(sections.get("skills")),
    ])
    core_pts = core_sections_count * 11.25  # max 45
    supporting_pts = (7.5 if sections.get("summary") else 0.0) + (
        7.5 if (sections.get("projects") or sections.get("certifications") or sections.get("achievements")) else 0.0
    )
    if wc < 30:
        wc_pts = 0.0
    elif wc <= 300:
        wc_pts = 20.0 * ((wc - 30) / 270.0)
    elif wc <= 900:
        wc_pts = 20.0
    else:
        wc_pts = max(8.0, 20.0 - (wc - 900) * 0.015)
    bullet_pts = min(20.0, bullets * 2.5)
    structure = clamp_score(core_pts + supporting_pts + wc_pts + bullet_pts)

    # 2) Summary / Career Pitch (0-100)
    summary_body = bodies.get("summary") or ""
    sum_words = len(tokenize(summary_body))
    if sections.get("summary") and sum_words >= 6:
        if sum_words < 18:
            len_pts = 18.0 + 32.0 * (sum_words / 18.0)
        elif sum_words <= 90:
            len_pts = 50.0
        else:
            len_pts = max(22.0, 50.0 - (sum_words - 90) * 0.35)
        sum_skills, _ = find_skills(summary_body)
        role_pts = (15.0 if detected_role else 6.0) + min(15.0, len(sum_skills) * 4.0)
        sum_verbs = count_action_verbs(summary_body)
        sum_metrics = len(_METRIC_RE.findall(summary_body)) + (1 if re.search(r"\b\d{1,2}\+?\s*(?:years?|yrs?)\b", summary_body, re.I) else 0)
        impact_pts = min(20.0, sum_verbs * 6.0 + sum_metrics * 8.0)
        summary_q = clamp_score(len_pts + role_pts + impact_pts)
    else:
        # Check opening header lines if untitled pitch exists
        top_text = "\n".join(lines[:4])
        top_skills, _ = find_skills(top_text)
        summary_q = clamp_score((14 if detected_role else 0) + min(12, len(top_skills) * 4) + (6 if len(tokenize(bodies.get("header") or "")) >= 15 else 0))

    # 3) Experience / Practical Projects (0-100, fair for freshers & experienced)
    exp_block = bodies.get("experience") or ""
    proj_block = bodies.get("projects") or ""
    practical_text = "\n".join(p for p in [exp_block, proj_block] if p)
    practical_bullets = sum(1 for ln in practical_text.splitlines() if _BULLET_RE.match(ln.strip()))
    practical_words = len(tokenize(practical_text))
    practical_verbs = count_action_verbs(practical_text) if practical_text else verbs
    practical_metrics = len(_METRIC_RE.findall(practical_text)) if practical_text else numbers

    if is_fresher:
        has_work_or_intern = bool(sections.get("experience") or exp_info["has_internship"])
        anchor_pts = (25.0 if has_work_or_intern else 0.0) + (
            18.0 if (not has_work_or_intern and sections.get("projects") and practical_words >= 25) else (6.0 if sections.get("projects") else 0.0)
        )
        anchor_pts = min(28.0, anchor_pts)
        verb_pts = min(24.0, practical_verbs * 4.5)
        metric_pts = min(24.0, practical_metrics * 6.0)
        depth_pts = min(14.0, practical_bullets * 2.5) + min(10.0, practical_words / 18.0)
        exp_q = clamp_score(anchor_pts + verb_pts + metric_pts + depth_pts)
    else:
        exp_present_pts = 22.0 if sections.get("experience") else (8.0 if exp_info["years"] else 0.0)
        timeline_pts = min(10.0, (exp_info["years"] or 0) * 2.5)
        depth_pts = min(24.0, max(practical_bullets, bullets // 2) * 3.0) + min(8.0, len(tokenize(exp_block)) / 25.0)
        metric_pts = min(22.0, practical_metrics * 4.5)
        verb_pts = min(14.0, practical_verbs * 2.5)
        exp_q = clamp_score(exp_present_pts + timeline_pts + depth_pts + metric_pts + verb_pts)

    # 4) Education (0-100, truly continuous from extracted academic signals)
    edu_info = _education_details(t, bodies, cand_edu, cand_degree)
    tier_pts_map = {"High School": 18.0, "Diploma": 26.0, "Bachelor's": 36.0, "Master's": 42.0, "PhD": 46.0}
    tier_pts = tier_pts_map.get(cand_edu, 16.0 if edu_info["has_institution"] else 0.0)
    edu_sec_pts = 18.0 if sections.get("education") else (8.0 if cand_edu else 0.0)
    spec_pts = min(16.0, len(tokenize(cand_degree)) * 3.2) if cand_degree else (8.0 if edu_info["has_institution"] else 0.0)
    acad_extras = (8.0 if edu_info["has_grad_year"] else 0.0) + (7.0 if (edu_info["has_gpa"] or edu_info["has_honors"]) else 0.0) + (5.0 if sections.get("certifications") else 0.0)
    edu_q = clamp_score(tier_pts + edu_sec_pts + spec_pts + acad_extras) if (cand_edu or sections.get("education") or edu_info["has_institution"]) else 0

    # 5) Skills (0-100, smooth 0..100 without floor or cap)
    if not skills:
        skills_q = 0
    else:
        count_pts = 50.0 * (1.0 - math.exp(-len(skills) / 7.5))
        cat_pts = min(24.0, len(by_cat) * 4.8)
        sec_pts = 14.0 if sections.get("skills") else 4.0
        context_text = (practical_text + "\n" + summary_body).lower()
        evidenced = sum(1 for s in skills if canonicalize_skill(s) in context_text or s in context_text) if context_text.strip() else 0
        evidence_pts = min(12.0, 12.0 * (evidenced / max(1, min(len(skills), 8))))
        skills_q = clamp_score(count_pts + cat_pts + sec_pts + evidence_pts)

    # 6) ATS Compatibility / Readability (0-100)
    contact_pts = (11.0 if has_email else 0.0) + (8.0 if has_phone else 0.0) + (6.0 if (has_linkedin or has_github or has_portfolio) else 0.0)
    sec_parse_pts = min(25.0, core_sections_count * 6.25)

    # Hygiene: ratio of normal alphanumeric/punctuation vs strange glyphs, plus reasonable line lengths
    clean_chars = sum(1 for ch in t if ch.isalnum() or ch in " .,;:-+/()%\n@•*'")
    char_ratio = clean_chars / max(1, len(t))
    hygiene_pts = max(0.0, min(15.0, (char_ratio - 0.70) / 0.28 * 15.0)) if t else 0.0
    long_line_penalty = sum(1 for ln in lines if len(ln.split()) > 45)
    scannability_pts = max(0.0, 10.0 - long_line_penalty * 2.0 - max(0, long_sentences - 4) * 1.5)

    # Keyword density & word count balance (detect thin stubs OR unnatural keyword stuffing)
    freq: Dict[str, int] = {}
    for w in words:
        if len(w) > 3:
            freq[w] = freq.get(w, 0) + 1
    max_rep_ratio = (max(freq.values()) / max(1, wc)) if freq else 0.0
    stuffing_penalty = max(0.0, (max_rep_ratio - 0.06) * 180.0)
    depth_ats_pts = (13.0 if 180 <= wc <= 950 else (13.0 * min(1.0, wc / 180.0) if wc < 180 else max(5.0, 13.0 - (wc - 950) * 0.01)))
    kw_pts = max(0.0, min(12.0, len(kws) * 0.45) - stuffing_penalty)
    ats = clamp_score(contact_pts + sec_parse_pts + hygiene_pts + scannability_pts + depth_ats_pts + kw_pts)

    # 7) Clarity & Impact (0-100)
    content_scale = min(1.0, wc / 120.0) if wc < 120 else 1.0
    concise_ratio = 1.0 - (long_sentences / max(1, len(sentences))) if sentences else 0.0
    concise_pts = 35.0 * concise_ratio
    verb_clarity_pts = min(30.0, verbs * 3.8)
    quant_clarity_pts = min(20.0, numbers * 4.5)
    phrase_pts = max(0.0, 15.0 - len(weak) * 4.0)
    clarity = clamp_score((concise_pts + verb_clarity_pts + quant_clarity_pts + phrase_pts) * content_scale)

    # 8) Recruiter Readability (0-100)
    recruiter = clamp_score(
        structure * 0.30 + summary_q * 0.20 + skills_q * 0.25 + clarity * 0.25
    )

    # 9) Career-stage-aware Overall Score (0-100)
    if is_fresher:
        overall = clamp_score(
            skills_q * 0.22
            + exp_q * 0.20
            + structure * 0.16
            + ats * 0.14
            + edu_q * 0.14
            + clarity * 0.08
            + summary_q * 0.06
        )
    else:
        overall = clamp_score(
            exp_q * 0.28
            + skills_q * 0.18
            + structure * 0.16
            + ats * 0.14
            + clarity * 0.10
            + summary_q * 0.08
            + edu_q * 0.06
        )

    ats_risks = []
    if wc < 150:
        ats_risks.append("Resume is thin (<150 words); add concrete project/experience detail.")
    if not has_email:
        ats_risks.append("No email detected; ATS contact parsing may fail.")
    if not has_phone:
        ats_risks.append("No phone number detected in contact header.")
    if not practical_section:
        ats_risks.append("No Work Experience, Internship, or Projects section heading detected.")
    if not sections.get("skills"):
        ats_risks.append("No dedicated Skills heading detected; ATS keyword indexing may miss core skills.")
    if long_sentences > 5:
        ats_risks.append(f"{long_sentences} long sentences (>28 words) reduce readability.")
    if stuffing_penalty > 2:
        ats_risks.append("High word repetition detected; keep keywords natural rather than repeated.")

    category_reasons = {
        "structure": f"{core_sections_count}/4 core sections detected; {bullets} formatted bullets across {wc} words.",
        "summary": (
            f"Summary block covers {sum_words} words." if sections.get("summary")
            else "No dedicated summary/objective heading; add a 2-4 line targeted intro."
        ),
        "experience": (
            f"Evaluated fairly for entry-level/fresher profile ({practical_verbs} action verbs, {practical_metrics} quantified signals)."
            if is_fresher
            else f"{exp_info['years'] if exp_info['years'] is not None else 'Unstated'} yrs work span detected; {practical_verbs} action verbs and {practical_metrics} measurable signals."
        ),
        "education": (
            f"Detected {cand_degree or cand_edu or 'academic details'}"
            + (" with GPA/honors." if (edu_info["has_gpa"] or edu_info["has_honors"]) else ".")
            if edu_q > 0 else "No clear Education section or degree credentials detected."
        ),
        "skills": f"{len(skills)} verified skills across {len(by_cat)} categories.",
        "ats_readability": f"Contact: {'email' if has_email else 'no email'}/{'phone' if has_phone else 'no phone'}; {len(ats_risks)} ATS warning(s) across {wc} words.",
        "clarity": f"{verbs} strong action verbs, {numbers} quantified outcomes, {len(weak)} weak phrases.",
        "recruiter_readability": "6-second skim index combining layout structure, role intro clarity, skill visibility, and conciseness.",
    }

    return {
        "overall_score": overall,
        "career_stage": "entry_level" if is_fresher else "experienced",
        "experience_years": exp_info["years"],
        "category_scores": {
            "structure": structure,
            "summary": summary_q,
            "experience": exp_q,
            "education": edu_q,
            "skills": skills_q,
            "ats_readability": ats,
            "clarity": clarity,
            "recruiter_readability": recruiter,
        },
        "category_reasons": category_reasons,
        "skills": skills,
        "skills_by_category": by_cat,
        "sections": sections,
        "bullets": bullets,
        "numbers": numbers,
        "verbs": verbs,
        "weak": weak,
        "word_count": wc,
        "long_sentences": long_sentences,
        "has_email": has_email,
        "has_phone": has_phone,
        "has_linkedin": has_linkedin,
        "has_github": has_github,
        "ats_risks": ats_risks,
        "ats_breakdown": {
            "contactability": clamp_score((contact_pts / 25.0) * 100),
            "section_parseability": clamp_score((sec_parse_pts / 25.0) * 100),
            "formatting_hygiene": clamp_score(((hygiene_pts + scannability_pts) / 25.0) * 100),
            "keyword_balance": clamp_score(((depth_ats_pts + kw_pts) / 25.0) * 100),
        },
        "keywords": kws,
    }


def score_experience_fit(req_exp: dict, candidate_years: Optional[float], exp_info: Optional[dict] = None) -> Tuple[Optional[int], str]:
    """Compare required experience against candidate's work experience fairly (including freshers)."""
    lo = req_exp.get("min")
    hi = req_exp.get("max")
    if lo is None and hi is None:
        return None, "not specified"

    entry_req = lo == 0 and (hi is None or hi <= 2)
    if entry_req:
        if candidate_years is None:
            if exp_info and (exp_info.get("is_fresher") or exp_info.get("has_internship") or exp_info.get("has_projects")):
                return 92, "entry-level fit"
            return 78, "entry-level role"
        if candidate_years <= (hi if hi is not None else 2):
            return 100, "within range"
        return clamp_score(max(65, 100 - (candidate_years - (hi or 2)) * 7)), "above range"

    if candidate_years is None:
        if exp_info and exp_info.get("has_internship"):
            # Internships represent ~0.5 yr practical exposure against junior vs senior bars
            return clamp_score(100 * min(1.0, (0.5 / max(1, lo)) ** 1.1)), "internship only"
        return clamp_score(max(10, 45 - lo * 6)), "unknown"

    if hi is None:
        if candidate_years >= lo:
            return 100, "meets"
        ratio = max(0.0, candidate_years / max(0.5, lo))
        return clamp_score(100 * (ratio ** 1.15)), "below"

    if lo <= candidate_years <= hi:
        return 100, "within range"
    if candidate_years > hi:
        return clamp_score(max(68, 100 - (candidate_years - hi) * 7)), "above range"
    ratio = max(0.0, candidate_years / max(0.5, lo))
    return clamp_score(100 * (ratio ** 1.15)), "below"


def score_education_fit(req_education: str, candidate_education: str) -> Tuple[Optional[int], str]:
    if not req_education:
        return None, "not specified"
    if not candidate_education:
        return 15, "not stated"
    try:
        req_idx = EDUCATION_ORDER.index(req_education)
        cand_idx = EDUCATION_ORDER.index(candidate_education)
    except ValueError:
        return 45, "unmatched"
    if cand_idx >= req_idx:
        return 100, "meets"
    diff = req_idx - cand_idx
    if diff == 1:
        return 55, "below"
    return max(15, 55 - (diff - 1) * 20), "below"


def score_location_fit(req_location: str, candidate_location: str) -> Tuple[Optional[int], str]:
    if not req_location:
        return None, "not specified"
    if not candidate_location:
        return 25, "not stated"
    req_l, cand_l = req_location.lower(), candidate_location.lower()
    if req_l == cand_l or req_l in cand_l or cand_l in req_l:
        return 100, "match"
    if "remote" in req_l or "remote" in cand_l or "anywhere" in req_l:
        return 85, "remote-friendly"
    return 15, "different"


def compute_text_alignment(resume_text: str, target_text: str, target_role: str = "", resume_role: str = "", raw_cos: Optional[float] = None) -> Tuple[int, float]:
    """Blend TF-IDF cosine, important keyword recall, and role title overlap into 0-100."""
    if raw_cos is None:
        try:
            vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=2500)
            m = vec.fit_transform([resume_text or "", target_text or ""])
            raw_cos = float(cosine_similarity(m[0], m[1])[0][0])
        except Exception:
            raw_cos = 0.0

    # Raw cosine for two realistic multi-paragraph documents tops around ~0.55;
    # map smoothly [0..0.60] -> [0..100] without collapsing valid matches into 25%.
    cos_component = min(1.0, max(0.0, raw_cos / 0.55)) * 100.0

    target_kws = keywords(target_text, 25)
    rl = (resume_text or "").lower()
    if target_kws:
        kw_hits = sum(1 for k in target_kws if k.lower() in rl)
        kw_recall = (kw_hits / len(target_kws)) * 100.0
    else:
        kw_recall = cos_component

    if target_role:
        tr_tokens = set(re.findall(r"[a-z0-9+#.]+", target_role.lower()))
        rr_tokens = set(re.findall(r"[a-z0-9+#.]+", (resume_role or rl[:350]).lower()))
        tr_clean = tr_tokens - {"developer", "engineer", "specialist"} or tr_tokens
        role_score = (len(tr_clean & rr_tokens) / max(1, len(tr_clean))) * 100.0
        combined = cos_component * 0.45 + kw_recall * 0.35 + role_score * 0.20
    else:
        combined = cos_component * 0.55 + kw_recall * 0.45

    return clamp_score(combined), round(raw_cos, 3)
