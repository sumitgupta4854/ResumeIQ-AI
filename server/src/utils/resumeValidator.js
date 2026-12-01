const RESUME_REJECTION_MESSAGE =
  'This document does not appear to be a valid resume. Please upload your Resume/CV.';

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g;
const PROFILE_LINK_RE = /(?:linkedin\.com\/in\/|github\.com\/)/i;
const DATE_SPAN_RE = /\b(?:19\d{2}|20\d{2})\s*(?:-|–|—|to)\s*(?:19\d{2}|20\d{2}|present|current|now)\b/i;

const HEADING_PATTERNS = {
  skills: /^(?:technical\s+skills|core\s+competencies|key\s+skills|skills(?:\s*&\s*tools)?|technologies|tech\s+stack|areas\s+of\s+expertise)$/i,
  education: /^(?:education|academic\s+background|academic\s+qualifications|educational\s+qualifications|qualifications|academics)$/i,
  experience: /^(?:work\s+experience|professional\s+experience|employment\s+history|experience|internships?|career\s+history)$/i,
  projects: /^(?:projects|academic\s+projects|personal\s+projects|key\s+projects|selected\s+projects)$/i,
  summary: /^(?:professional\s+summary|career\s+summary|summary|career\s+objective|objective|profile|about\s+me)$/i,
  otherCv: /^(?:certifications?|achievements?|awards?|languages?|interests?|hobbies|declaration|curriculum\s+vitae|resume)$/i
};

const DEGREE_RE = /\b(?:b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|bca|mca|bba|mba|bachelor(?:'?s)?|master(?:'?s)?|ph\.?\s?d|diploma|cgpa|gpa|university|institute\s+of\s+technology)\b/i;

const SKILL_TERMS_RE = /\b(?:python|java|javascript|typescript|react|node\.?js|sql|mysql|postgresql|mongodb|html|css|docker|kubernetes|aws|azure|gcp|git|c\+\+|c#|django|flask|fastapi|spring|angular|vue|excel|power\s*bi|tableau|machine\s+learning|deep\s+learning|data\s+analysis|communication|leadership|management|accounting|marketing|sales|photoshop|figma|linux|rest\s*api)\b/gi;

const INVOICE_MARKERS = [
  /\btax\s+invoice\b/i,
  /\binvoice\s*(?:no|number|id|#|:)\b/i,
  /\bbill\s+to\b/i,
  /\bship\s+to\b/i,
  /\bsubtotal\b/i,
  /\bgrand\s+total\b/i,
  /\bamount\s+due\b/i,
  /\bbalance\s+due\b/i,
  /\bgstin\b/i,
  /\bunit\s+price\b/i,
  /\bpayment\s+terms\b/i,
  /\bpurchase\s+order\b/i,
  /\bbank\s+statement\b/i
];

const CERTIFICATE_MARKERS = [
  /\bthis\s+is\s+to\s+certify\s+that\b/i,
  /\bcertificate\s+of\s+(?:completion|achievement|appreciation|participation|merit|excellence)\b/i,
  /\bhereby\s+certifies\b/i,
  /\bhas\s+successfully\s+completed\b/i,
  /\bawarded\s+to\b/i,
  /\bproudly\s+presented\s+to\b/i,
  /\bauthorized\s+signatory\b/i,
  /\bcredential\s+id\b/i
];

const BOOK_NOTES_MARKERS = [
  /\btable\s+of\s+contents\b/i,
  /\bisbn[\s:-]*\d/i,
  /\ball\s+rights\s+reserved\b/i,
  /\bpublished\s+by\b/i,
  /\bchapter\s+(?:1|2|3|one|two)\b/i,
  /\blecture\s+notes\b/i,
  /\bbibliography\b/i,
  /\bpreface\b/i,
  /\bliterature\s+review\b/i,
  /\bfigure\s+\d+[:.]/i,
  /\bexercise\s+\d+/i
];

function hasPhone(text) {
  const matches = text.match(PHONE_RE) || [];
  return matches.some((m) => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  });
}

function detectHeadings(text) {
  const found = new Set();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^[\s•\-*#]+/, '').replace(/[:\-]+$/, '').trim();
    if (!line || line.length > 42) continue;
    for (const [key, pattern] of Object.entries(HEADING_PATTERNS)) {
      if (pattern.test(line)) found.add(key);
    }
  }
  return found;
}

function hasLikelyNameHeader(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 6)) {
    if (line.length > 45 || /[@\d:;!?()]|http|www\.|chapter|invoice|certificate/i.test(line)) continue;
    const words = line.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z.\-']+$/.test(w))) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether extracted PDF/DOCX text represents a genuine resume/CV.
 * Accepts fresher resumes without work experience while rejecting books,
 * invoices, certificates, lecture notes, and random PDFs.
 */
export function validateResumeText(rawText) {
  const text = (rawText || '').trim();
  const words = text ? text.split(/\s+/) : [];
  if (text.length < 50 || words.length < 10) {
    return {
      valid: false,
      reason: 'Could not extract enough readable text. The file may be empty, scanned, or unreadable.'
    };
  }

  const headings = detectHeadings(text);
  const headingCount = headings.size;
  const hasEmail = EMAIL_RE.test(text);
  const hasPhoneNum = hasPhone(text);
  const hasLink = PROFILE_LINK_RE.test(text);
  const hasContact = hasEmail || hasPhoneNum || hasLink;
  const hasName = hasLikelyNameHeader(text);

  const hasDegree = DEGREE_RE.test(text);
  const skillHits = new Set((text.match(SKILL_TERMS_RE) || []).map((s) => s.toLowerCase()));
  const hasDates = DATE_SPAN_RE.test(text);

  const invoiceHits = INVOICE_MARKERS.filter((re) => re.test(text)).length;
  if (invoiceHits >= 2 && headingCount < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const certHits = CERTIFICATE_MARKERS.filter((re) => re.test(text)).length;
  if ((certHits >= 2 || (certHits >= 1 && text.length < 1800)) && headingCount < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const bookHits = BOOK_NOTES_MARKERS.filter((re) => re.test(text)).length;
  if (bookHits >= 2 && headingCount < 3) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }
  if (words.length > 1800 && headingCount < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  let score = 0;
  if (hasEmail) score += 2;
  if (hasPhoneNum) score += 2;
  if (hasLink) score += 1;
  if (hasName) score += 1;
  score += Math.min(headingCount * 2, 8);
  if (hasDegree) score += 2;
  if (skillHits.size >= 3) score += 2;
  else if (skillHits.size >= 1) score += 1;
  if (hasDates) score += 1;

  const pillars = [
    hasContact,
    headings.has('education') || hasDegree,
    headings.has('skills') || skillHits.size >= 2,
    headings.has('experience') || headings.has('projects') || hasDates,
    headings.has('summary') || headings.has('otherCv') || hasName
  ].filter(Boolean).length;

  if (score >= 5 && pillars >= 2 && (headingCount >= 1 || (hasContact && (hasDegree || skillHits.size >= 2)))) {
    return { valid: true };
  }

  return { valid: false, reason: RESUME_REJECTION_MESSAGE };
}

export { RESUME_REJECTION_MESSAGE };
