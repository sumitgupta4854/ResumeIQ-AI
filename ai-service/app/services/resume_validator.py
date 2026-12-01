"""Resume/CV document validation to reject books, invoices, certificates, and notes."""
import re

RESUME_REJECTION_MESSAGE = (
    "This document does not appear to be a resume. Please upload a valid resume/CV."
)

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{3,4}\)?[\s.\-]?)\d{3,4}[\s.\-]?\d{3,4}")
_PROFILE_LINK_RE = re.compile(r"(?:linkedin\.com/in/|github\.com/)", re.I)

_SECTION_PATTERNS = {
    "skills": re.compile(r"\b(?:technical\s+skills|core\s+competencies|key\s+skills|skills|technologies|tech\s+stack|tools\s*&\s*technologies)\b", re.I),
    "education": re.compile(r"\b(?:education|academic\s+background|academic\s+qualifications|qualifications|university|college|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|bca|mca|bachelor(?:'?s)?|master(?:'?s)?|mba|phd|diploma|cgpa|gpa)\b", re.I),
    "experience": re.compile(r"\b(?:work\s+experience|professional\s+experience|employment\s+history|experience|internship|internships|career\s+history)\b", re.I),
    "projects": re.compile(r"\b(?:projects|academic\s+projects|personal\s+projects|key\s+projects)\b", re.I),
    "summary": re.compile(r"\b(?:professional\s+summary|career\s+summary|summary|career\s+objective|objective|profile|about\s+me)\b", re.I),
}

_SKILL_TERMS_RE = re.compile(
    r"\b(?:python|java|javascript|typescript|react|node\.?js|sql|mysql|postgresql|mongodb|html|css|docker|aws|azure|git|c\+\+|c#|django|flask|fastapi|spring|angular|vue|excel|power\s*bi|tableau|machine\s+learning|data\s+analysis|communication|leadership|management|accounting|marketing|sales|photoshop|figma)\b",
    re.I,
)

_INVOICE_MARKERS = [
    re.compile(r"\btax\s+invoice\b", re.I),
    re.compile(r"\binvoice\s*(?:no|number|#|:)\b", re.I),
    re.compile(r"\bbill\s+to\b", re.I),
    re.compile(r"\bship\s+to\b", re.I),
    re.compile(r"\bsubtotal\b", re.I),
    re.compile(r"\bgrand\s+total\b", re.I),
    re.compile(r"\bamount\s+due\b", re.I),
    re.compile(r"\bgstin\b", re.I),
    re.compile(r"\bunit\s+price\b", re.I),
    re.compile(r"\bpayment\s+terms\b", re.I),
]

_CERTIFICATE_MARKERS = [
    re.compile(r"\bthis\s+is\s+to\s+certify\s+that\b", re.I),
    re.compile(r"\bcertificate\s+of\s+(?:completion|achievement|appreciation|participation|merit)\b", re.I),
    re.compile(r"\bhereby\s+certifies\b", re.I),
    re.compile(r"\bhas\s+successfully\s+completed\b", re.I),
    re.compile(r"\bawarded\s+to\b", re.I),
    re.compile(r"\bauthorized\s+signatory\b", re.I),
]

_BOOK_NOTES_MARKERS = [
    re.compile(r"\btable\s+of\s+contents\b", re.I),
    re.compile(r"\bisbn[\s:\-]*\d", re.I),
    re.compile(r"\ball\s+rights\s+reserved\b", re.I),
    re.compile(r"\bpublished\s+by\b", re.I),
    re.compile(r"\bchapter\s+1\b", re.I),
    re.compile(r"\bchapter\s+2\b", re.I),
    re.compile(r"\blecture\s+notes\b", re.I),
    re.compile(r"\bbibliography\b", re.I),
]


def _has_phone(text: str) -> bool:
    for m in _PHONE_RE.finditer(text):
        digits = re.sub(r"\D", "", m.group(0))
        if 10 <= len(digits) <= 15:
            return True
    return False


def validate_resume_text(raw_text: str) -> tuple[bool, str]:
    text = (raw_text or "").strip()
    if len(text) < 50 or len(text.split()) < 10:
        return False, "Could not extract enough readable text. The file may be empty, scanned, or unreadable."

    has_contact = bool(_EMAIL_RE.search(text) or _has_phone(text) or _PROFILE_LINK_RE.search(text))
    has_skills_heading = bool(_SECTION_PATTERNS["skills"].search(text))
    skill_hits = {s.lower() for s in _SKILL_TERMS_RE.findall(text)}
    has_skills = has_skills_heading or len(skill_hits) >= 2
    has_education = bool(_SECTION_PATTERNS["education"].search(text))
    has_experience = bool(_SECTION_PATTERNS["experience"].search(text))
    has_projects = bool(_SECTION_PATTERNS["projects"].search(text))
    has_summary = bool(_SECTION_PATTERNS["summary"].search(text))

    section_hits = sum([has_skills_heading, has_education, has_experience, has_projects, has_summary])
    category_count = sum([has_contact, has_skills, has_education, has_experience, has_projects, has_summary])

    if sum(1 for r in _INVOICE_MARKERS if r.search(text)) >= 2 and section_hits < 2:
        return False, RESUME_REJECTION_MESSAGE
    if sum(1 for r in _CERTIFICATE_MARKERS if r.search(text)) >= 2 and section_hits < 2:
        return False, RESUME_REJECTION_MESSAGE
    if sum(1 for r in _BOOK_NOTES_MARKERS if r.search(text)) >= 2 and (not has_contact or section_hits < 2):
        return False, RESUME_REJECTION_MESSAGE

    if category_count >= 2 and (section_hits >= 1 or category_count >= 3):
        return True, ""

    return False, RESUME_REJECTION_MESSAGE
