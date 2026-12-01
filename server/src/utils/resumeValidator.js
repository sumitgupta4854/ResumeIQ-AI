const RESUME_REJECTION_MESSAGE =
  'This document does not appear to be a resume. Please upload a valid resume/CV.';

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/;
const PROFILE_LINK_RE = /(?:linkedin\.com\/in\/|github\.com\/)/i;

const SECTION_PATTERNS = {
  skills: /\b(?:technical\s+skills|core\s+competencies|key\s+skills|skills|technologies|tech\s+stack|tools\s*&\s*technologies)\b/i,
  education: /\b(?:education|academic\s+background|academic\s+qualifications|qualifications|university|college|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|bca|mca|bachelor(?:'?s)?|master(?:'?s)?|mba|phd|diploma|cgpa|gpa)\b/i,
  experience: /\b(?:work\s+experience|professional\s+experience|employment\s+history|experience|internship|internships|career\s+history)\b/i,
  projects: /\b(?:projects|academic\s+projects|personal\s+projects|key\s+projects)\b/i,
  summary: /\b(?:professional\s+summary|career\s+summary|summary|career\s+objective|objective|profile|about\s+me)\b/i
};

const SKILL_TERMS_RE = /\b(?:python|java|javascript|typescript|react|node\.?js|sql|mysql|postgresql|mongodb|html|css|docker|aws|azure|git|c\+\+|c#|django|flask|fastapi|spring|angular|vue|excel|power\s*bi|tableau|machine\s+learning|data\s+analysis|communication|leadership|management|accounting|marketing|sales|photoshop|figma)\b/gi;

const INVOICE_MARKERS = [
  /\btax\s+invoice\b/i,
  /\binvoice\s*(?:no|number|#|:)\b/i,
  /\bbill\s+to\b/i,
  /\bship\s+to\b/i,
  /\bsubtotal\b/i,
  /\bgrand\s+total\b/i,
  /\bamount\s+due\b/i,
  /\bgstin\b/i,
  /\bunit\s+price\b/i,
  /\bpayment\s+terms\b/i
];

const CERTIFICATE_MARKERS = [
  /\bthis\s+is\s+to\s+certify\s+that\b/i,
  /\bcertificate\s+of\s+(?:completion|achievement|appreciation|participation|merit)\b/i,
  /\bhereby\s+certifies\b/i,
  /\bhas\s+successfully\s+completed\b/i,
  /\bawarded\s+to\b/i,
  /\bauthorized\s+signatory\b/i
];

const BOOK_NOTES_MARKERS = [
  /\btable\s+of\s+contents\b/i,
  /\bisbn[\s:-]*\d/i,
  /\ball\s+rights\s+reserved\b/i,
  /\bpublished\s+by\b/i,
  /\bchapter\s+1\b/i,
  /\bchapter\s+2\b/i,
  /\blecture\s+notes\b/i,
  /\bbibliography\b/i
];

function hasPhone(text) {
  const matches = text.match(new RegExp(PHONE_RE.source, 'g')) || [];
  return matches.some((m) => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  });
}

/**
 * Validates whether extracted PDF/DOCX text represents a genuine resume/CV.
 * Allows fresher resumes without work experience while rejecting books,
 * invoices, certificates, lecture notes, and random documents.
 */
export function validateResumeText(rawText) {
  const text = (rawText || '').trim();
  if (text.length < 50 || text.split(/\s+/).length < 10) {
    return {
      valid: false,
      reason: 'Could not extract enough readable text. The file may be empty, scanned, or unreadable.'
    };
  }

  const hasContact = EMAIL_RE.test(text) || hasPhone(text) || PROFILE_LINK_RE.test(text);
  const hasSkillsHeading = SECTION_PATTERNS.skills.test(text);
  const skillHits = new Set((text.match(SKILL_TERMS_RE) || []).map((s) => s.toLowerCase()));
  const hasSkills = hasSkillsHeading || skillHits.size >= 2;
  const hasEducation = SECTION_PATTERNS.education.test(text);
  const hasExperience = SECTION_PATTERNS.experience.test(text);
  const hasProjects = SECTION_PATTERNS.projects.test(text);
  const hasSummary = SECTION_PATTERNS.summary.test(text);

  const sectionHits = [hasSkillsHeading, hasEducation, hasExperience, hasProjects, hasSummary].filter(Boolean).length;
  const categoryCount = [hasContact, hasSkills, hasEducation, hasExperience, hasProjects, hasSummary].filter(Boolean).length;

  const invoiceHits = INVOICE_MARKERS.filter((re) => re.test(text)).length;
  if (invoiceHits >= 2 && sectionHits < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const certHits = CERTIFICATE_MARKERS.filter((re) => re.test(text)).length;
  if (certHits >= 2 && sectionHits < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const bookHits = BOOK_NOTES_MARKERS.filter((re) => re.test(text)).length;
  if (bookHits >= 2 && (!hasContact || sectionHits < 2)) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  // Genuine resume: at least 2 resume categories AND (explicit resume section OR >=3 categories)
  if (categoryCount >= 2 && (sectionHits >= 1 || categoryCount >= 3)) {
    return { valid: true };
  }

  return { valid: false, reason: RESUME_REJECTION_MESSAGE };
}

export { RESUME_REJECTION_MESSAGE };
