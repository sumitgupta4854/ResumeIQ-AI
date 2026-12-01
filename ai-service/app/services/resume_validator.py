"""Smart content-based Resume/CV validator to reject books, invoices, certificates, and notes."""
import re

RESUME_REJECTION_MESSAGE = (
    "This document does not appear to be a valid resume. Please upload your Resume/CV."
)

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{3,4}\)?[\s.\-]?)\d{3,4}[\s.\-]?\d{3,4}")
_PROFILE_LINK_RE = re.compile(r"(?:linkedin\.com/in/|github\.com/)", re.I)
_DATE_SPAN_RE = re.compile(r"\b(?:19\d{2}|20\d{2})\s*(?:-|–|—|to)\s*(?:19\d{2}|20\d{2}|present|current|now)\b", re.I)

_HEADING_PATTERNS = {
    "skills": re.compile(r"^(?:technical\s+skills|core\s+competencies|key\s+skills|skills(?:\s*&\s*tools)?|technologies|tech\s+stack|areas\s+of\s+expertise)$", re.I),
    "education": re.compile(r"^(?:education|academic\s+background|academic\s+qualifications|educational\s+qualifications|qualifications|academics)$", re.I),
    "experience": re.compile(r"^(?:work\s+experience|professional\s+experience|employment\s+history|experience|internships?|career\s+history)$", re.I),
    "projects": re.compile(r"^(?:projects|academic\s+projects|personal\s+projects|key\s+projects|selected\s+projects)$", re.I),
    "summary": re.compile(r"^(?:professional\s+summary|career\s+summary|summary|career\s+objective|objective|profile|about\s+me)$", re.I),
    "other_cv": re.compile(r"^(?:certifications?|achievements?|awards?|languages?|interests?|hobbies|declaration|curriculum\s+vitae|resume)$", re.I),
}

_DEGREE_RE = re.compile(
    r"\b(?:b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|bca|mca|bba|mba|bachelor(?:'?s)?|master(?:'?s)?|ph\.?\s?d|diploma|cgpa|gpa|university|institute\s+of\s+technology)\b",
    re.I,
)

_SKILL_TERMS_RE = re.compile(
    r"\b(?:python|java|javascript|typescript|react|node\.?js|sql|mysql|postgresql|mongodb|html|css|docker|kubernetes|aws|azure|gcp|git|c\+\+|c#|django|flask|fastapi|spring|angular|vue|excel|power\s*bi|tableau|machine\s+learning|deep\s+learning|data\s+analysis|communication|leadership|management|accounting|marketing|sales|photoshop|figma|linux|rest\s*api)\b",
    re.I,
)

_INVOICE_MARKERS = [
    re.compile(r"\btax\s+invoice\b", re.I),
    re.compile(r"\binvoice\s*(?:no|number|id|#|:)\b", re.I),
    re.compile(r"\bbill\s+to\b", re.I),
    re.compile(r"\bship\s+to\b", re.I),
    re.compile(r"\bsubtotal\b", re.I),
    re.compile(r"\bgrand\s+total\b", re.I),
    re.compile(r"\bamount\s+due\b", re.I),
    re.compile(r"\bbalance\s+due\b", re.I),
    re.compile(r"\bgstin\b", re.I),
    re.compile(r"\bunit\s+price\b", re.I),
    re.compile(r"\bpayment\s+terms\b", re.I),
    re.compile(r"\bpurchase\s+order\b", re.I),
    re.compile(r"\bbank\s+statement\b", re.I),
]

_CERTIFICATE_MARKERS = [
    re.compile(r"\bthis\s+is\s+to\s+certify\s+that\b", re.I),
    re.compile(r"\bcertificate\s+of\s+(?:completion|achievement|appreciation|participation|merit|excellence)\b", re.I),
    re.compile(r"\bhereby\s+certifies\b", re.I),
    re.compile(r"\bhas\s+successfully\s+completed\b", re.I),
    re.compile(r"\bawarded\s+to\b", re.I),
    re.compile(r"\bproudly\s+presented\s+to\b", re.I),
    re.compile(r"\bauthorized\s+signatory\b", re.I),
    re.compile(r"\bcredential\s+id\b", re.I),
]

_BOOK_NOTES_MARKERS = [
    re.compile(r"\btable\s+of\s+contents\b", re.I),
    re.compile(r"\bisbn[\s:\-]*\d", re.I),
    re.compile(r"\ball\s+rights\s+reserved\b", re.I),
    re.compile(r"\bpublished\s+by\b", re.I),
    re.compile(r"\bchapter\s+(?:1|2|3|one|two)\b", re.I),
    re.compile(r"\blecture\s+notes\b", re.I),
    re.compile(r"\bbibliography\b", re.I),
    re.compile(r"\bpreface\b", re.I),
    re.compile(r"\bliterature\s+review\b", re.I),
    re.compile(r"\bfigure\s+\d+[:.]", re.I),
    re.compile(r"\bexercise\s+\d+", re.I),
]


def _has_phone(text: str) -> bool:
    for m in _PHONE_RE.finditer(text):
        digits = re.sub(r"\D", "", m.group(0))
        if 10 <= len(digits) <= 15:
            return True
    return False


def _detect_headings(text: str) -> set[str]:
    found = set()
    for raw_line in text.splitlines():
        line = re.sub(r"^[\s•\-*#]+", "", raw_line.strip()).rstrip(":-").strip()
        if not line or len(line) > 42:
            continue
        for key, pattern in _HEADING_PATTERNS.items():
            if pattern.match(line):
                found.add(key)
    return found


def _has_likely_name_header(text: str) -> bool:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    for line in lines[:6]:
        if len(line) > 45 or re.search(r"[@\d:;!?()]|http|www\.|chapter|invoice|certificate", line, re.I):
            continue
        words = line.split()
        if 2 <= len(words) <= 4 and all(re.match(r"^[A-Za-z.\-']+$", w) for w in words):
            return True
    return False


def validate_resume_text(raw_text: str) -> tuple[bool, str]:
    text = (raw_text or "").strip()
    words = text.split()
    if len(text) < 50 or len(words) < 10:
        return False, "Could not extract enough readable text. The file may be empty, scanned, or unreadable."

    headings = _detect_headings(text)
    heading_count = len(headings)
    has_email = bool(_EMAIL_RE.search(text))
    has_phone = _has_phone(text)
    has_link = bool(_PROFILE_LINK_RE.search(text))
    has_contact = has_email or has_phone or has_link
    has_name = _has_likely_name_header(text)
    has_degree = bool(_DEGREE_RE.search(text))
    skill_hits = {s.lower() for s in _SKILL_TERMS_RE.findall(text)}
    has_dates = bool(_DATE_SPAN_RE.search(text))

    invoice_hits = sum(1 for r in _INVOICE_MARKERS if r.search(text))
    if invoice_hits >= 2 and heading_count < 2:
        return False, RESUME_REJECTION_MESSAGE

    cert_hits = sum(1 for r in _CERTIFICATE_MARKERS if r.search(text))
    if (cert_hits >= 2 or (cert_hits >= 1 and len(text) < 1800)) and heading_count < 2:
        return False, RESUME_REJECTION_MESSAGE

    book_hits = sum(1 for r in _BOOK_NOTES_MARKERS if r.search(text))
    if book_hits >= 2 and heading_count < 3:
        return False, RESUME_REJECTION_MESSAGE
    if len(words) > 1800 and heading_count < 2:
        return False, RESUME_REJECTION_MESSAGE

    score = 0
    if has_email:
        score += 2
    if has_phone:
        score += 2
    if has_link:
        score += 1
    if has_name:
        score += 1
    score += min(heading_count * 2, 8)
    if has_degree:
        score += 2
    if len(skill_hits) >= 3:
        score += 2
    elif len(skill_hits) >= 1:
        score += 1
    if has_dates:
        score += 1

    pillars = sum([
        has_contact,
        "education" in headings or has_degree,
        "skills" in headings or len(skill_hits) >= 2,
        "experience" in headings or "projects" in headings or has_dates,
        "summary" in headings or "other_cv" in headings or has_name,
    ])

    if score >= 5 and pillars >= 2 and (heading_count >= 1 or (has_contact and (has_degree or len(skill_hits) >= 2))):
        return True, ""

    return False, RESUME_REJECTION_MESSAGE
