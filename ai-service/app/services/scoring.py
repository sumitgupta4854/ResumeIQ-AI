from .candidate import detect_degree, detect_education, detect_role
from .scoring_engine import (
    compute_resume_quality,
    parse_resume_sections,
)


def detect_sections(text: str):
    sections, _ = parse_resume_sections(text)
    return {
        "summary": bool(sections.get("summary")),
        "experience": bool(sections.get("experience")),
        "education": bool(sections.get("education")),
        "skills": bool(sections.get("skills")),
        "projects": bool(sections.get("projects")),
        "certifications": bool(sections.get("certifications")),
        "contact": bool(sections.get("contact")),
    }


def score_resume(text: str):
    cand_edu = detect_education(text)
    cand_degree = detect_degree(text)
    detected_role = detect_role(text)

    q = compute_resume_quality(
        text,
        cand_edu=cand_edu,
        cand_degree=cand_degree,
        detected_role=detected_role,
    )

    sections = q["sections"]
    cats = q["category_scores"]
    skills = q["skills"]
    by_cat = q["skills_by_category"]
    verbs = q["verbs"]
    numbers = q["numbers"]
    bullets = q["bullets"]
    weak = q["weak"]
    wc = q["word_count"]
    long_sentences = q["long_sentences"]
    is_fresher = q["career_stage"] == "entry_level"

    strengths, weaknesses, recs = [], [], []
    if verbs >= 4:
        strengths.append(f"Strong action verbs used ({verbs} detected).")
    if numbers >= 3:
        strengths.append(f"Good quantification ({numbers} measurable outcomes/metrics).")
    if len(skills) >= 6:
        strengths.append(f"Solid skill coverage: {len(skills)} verified skills across {len(by_cat)} categories.")
    if sections.get("summary"):
        strengths.append("Targeted professional summary/objective section present.")
    if is_fresher and sections.get("projects"):
        strengths.append("Relevant project experience included and evaluated fairly for entry-level.")
    elif sections.get("experience"):
        strengths.append("Structured work experience section detected.")
    if cats["education"] >= 70:
        strengths.append(f"Complete education details ({cand_degree or cand_edu or 'Academic section'}).")

    if not sections.get("summary"):
        weaknesses.append("Missing professional summary or career objective section.")
    if not sections.get("experience") and not (is_fresher and sections.get("projects")):
        weaknesses.append("No Work Experience or Projects section detected.")
    if numbers < 2:
        weaknesses.append("Few quantified achievements or measurable outcomes.")
        recs.append("Add 2-4 measurable metrics where truthful (e.g., Reduced latency 35%, Served 10k users).")
    if bullets < 5:
        weaknesses.append("Few scannable bullet points.")
        recs.append("Format experience/projects as 3-5 concise action-verb bullets each.")
    if len(skills) < 5:
        weaknesses.append("Limited verified skills detected.")
        recs.append("Add a dedicated, categorized Skills section (Languages, Frameworks, Tools).")
    if cats["ats_readability"] < 70 and q["ats_risks"]:
        weaknesses.append(q["ats_risks"][0])

    if not q["has_email"] or not q["has_phone"]:
        recs.append("Ensure both email address and phone number appear cleanly in the top header.")
    if not q["has_linkedin"]:
        recs.append("Add your LinkedIn profile URL to the contact header.")
    if weak:
        recs.append("Replace passive/cliche phrasing with concrete outcomes: " + ", ".join(weak[:4]) + ".")
    if long_sentences > 5:
        recs.append("Shorten sentences over 28 words so recruiters and ATS can scan each point quickly.")
    if not sections.get("projects") and (is_fresher or cats["experience"] < 70):
        recs.append("Add 2-3 technical/practical projects with stack + measurable outcome.")
    recs.append("Tailor top skills and summary keywords truthfully to each target Job Description.")

    roadmap = [
        "1. Verify header contact info (email, phone, LinkedIn/GitHub).",
        "2. Add a concise 2-4 line summary aligned with your target role.",
        "3. Use action verbs + measurable outcomes in Experience/Project bullets.",
        "4. Organize verified technical & domain skills clearly.",
        "5. Run Job Match against your target JD before applying.",
    ]

    disclaimer = (
        "Diagnostic ATS and resume quality estimate computed deterministically from extracted resume text. "
        "It reflects structural and keyword alignment only — never a guaranteed hiring outcome."
    )

    return {
        "overall_score": q["overall_score"],
        "category_scores": cats,
        "category_reasons": q["category_reasons"],
        "career_stage": q["career_stage"],
        "skills": skills,
        "skills_by_category": by_cat,
        "strengths": strengths or ["Baseline resume content parsed; add targeted metrics and structured headings to raise score."],
        "weaknesses": weaknesses or ["No major structural gaps identified; focus on JD-specific tailoring."],
        "recommendations": recs,
        "roadmap": roadmap,
        "ats_findings": {
            "score": cats["ats_readability"],
            "has_email": q["has_email"],
            "has_phone": q["has_phone"],
            "has_linkedin": q["has_linkedin"],
            "has_github": q["has_github"],
            "risks": q["ats_risks"],
            "breakdown": q["ats_breakdown"],
            "category_reasons": q["category_reasons"],
            "note": disclaimer,
        },
        "section_feedback": {
            k: ("Found" if sections.get(k) else "Missing")
            for k in ["summary", "experience", "education", "skills", "projects", "certifications", "contact"]
        },
        "keyword_coverage": {
            "top_keywords": q["keywords"][:20],
            "word_count": wc,
            "bullets": bullets,
            "quantified_signals": numbers,
            "action_verbs": verbs,
        },
        "analysis_method": "shared-deterministic-ats-engine + TF-IDF",
    }
