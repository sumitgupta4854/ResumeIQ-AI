const RESUME_REJECTION_MESSAGE =
  'This document does not appear to be a valid resume. Please upload your Resume/CV.';

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g;
const PROFILE_LINK_RE = /(?:linkedin\.com\/in\/|github\.com\/|behance\.net\/|dribbble\.com\/)/i;
const DATE_SPAN_RE = /(?:\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+|(?:0?[1-9]|1[0-2])\/)?\b(?:19\d{2}|20\d{2})\b\s*(?:-|–|—|to|until)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+|(?:0?[1-9]|1[0-2])\/)?(?:19\d{2}|20\d{2}|present|current|now)\b/i;

const HEADING_PATTERNS = {
  skills: /^(?:technical\s+skills|core\s+competencies|core\s+skills|key\s+skills|skills(?:\s*&\s*tools)?|technologies|tech\s+stack|areas\s+of\s+expertise|technical\s+proficiency|competencies)$/i,
  education: /^(?:education|academic\s+background|academic\s+qualifications|educational\s+qualifications|educational\s+background|qualifications|academics|schooling)$/i,
  experience: /^(?:work\s+experience|professional\s+experience|employment\s+history|experience|internships?(?:\s*&\s*training)?|career\s+history|work\s+history|professional\s+background|employment|industrial\s+training)$/i,
  projects: /^(?:projects|academic\s+projects|personal\s+projects|key\s+projects|selected\s+projects|technical\s+projects|portfolio)$/i,
  summary: /^(?:professional\s+summary|career\s+summary|executive\s+summary|summary|career\s+objective|objective|profile|about\s+me|overview)$/i,
  otherCv: /^(?:certifications?|certificates|achievements?|awards?|languages?|interests?|hobbies|declaration|curriculum\s+vitae|resume|volunteering|extracurricular(?:\s+activities)?|publications|core\s+strengths|relevant\s+coursework)$/i
};

const DEGREE_RE = /\b(?:b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?s\.?|m\.?\s?s\.?|b\.?\s?a\.?|m\.?\s?a\.?|b\.?\s?com|b\.?\s?pharm|m\.?\s?pharm|mbbs|llb|llm|b\.?\s?ed|m\.?\s?ed|bca|mca|bba|mba|pgdm|ph\.?\s?d|diploma|associate\s+degree|polytechnic|chartered\s+accountant|cfa|bachelor(?:'?s)?|master(?:'?s)?|cgpa|gpa|university|institute\s+of\s+technology|high\s+school|hsc|ssc)\b/i;

const SKILL_TERMS_RE = /\b(?:python|java|javascript|typescript|react|node\.?js|next\.?js|sql|mysql|postgresql|mongodb|html|css|docker|kubernetes|aws|azure|gcp|git|c\+\+|c#|django|flask|fastapi|spring|angular|vue|excel|power\s*bi|tableau|machine\s+learning|deep\s+learning|data\s+analysis|communication|leadership|management|accounting|marketing|sales|photoshop|figma|linux|rest\s*api|tally|gst|auditing|financial\s+modeling|bookkeeping|sap|quickbooks|taxation|budgeting|patient\s+care|clinical|nursing|pharmacy|diagnosis|recruitment|onboarding|payroll|crm|seo|supply\s+chain|logistics|operations|project\s+management|procurement|customer\s+service|autocad|solidworks|matlab|teaching|curriculum|agile|scrum|troubleshooting)\b/gi;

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
  /\bbank\s+statement\b/i,
  /\bpayslip\b/i,
  /\bsalary\s+slip\b/i,
  /\bnet\s+(?:pay|salary)\b/i,
  /\border\s+(?:id|summary)\b/i,
  /\btracking\s+number\b/i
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
  /\bchapter\s+(?:1|2|3|4|5|one|two|three)\b/i,
  /\blecture\s+notes\b/i,
  /\bbibliography\b/i,
  /\bpreface\b/i,
  /\bliterature\s+review\b/i,
  /\bfigure\s+\d+[:.]/i,
  /\bexercise\s+\d+/i,
  /\bdoi\s*:\s*10\./i,
  /\bquestion\s+(?:1|2|paper)\b/i,
  /\badmit\s+card\b/i,
  /\bhall\s+ticket\b/i,
  /\bboarding\s+pass\b/i,
  /\bsyllabus\b/i,
  /\bgrading\s+policy\b/i
];

const JD_MARKERS = [
  /\bjob\s+description\b/i,
  /\babout\s+the\s+role\b/i,
  /\bwe\s+are\s+looking\s+for\b/i,
  /\bwhat\s+you(?:'ll|\s+will)\s+(?:do|bring)\b/i,
  /\bequal\s+opportunity\s+employer\b/i,
  /\bsalary\s+range\b/i,
  /\bbenefits\s+include\b/i,
  /\bapply\s+now\b/i,
  /\breports\s+to\s*:/i
];

const COVER_LETTER_MARKERS = [
  /\bdear\s+(?:hiring\s+manager|recruiter|sir|madam)\b/i,
  /\bto\s+whom\s+it\s+may\s+concern\b/i,
  /\bi\s+am\s+writing\s+to\s+apply\b/i,
  /\bplease\s+find\s+attached\s+my\s+resume\b/i,
  /\byours\s+(?:sincerely|faithfully|truly)\b/i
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
    // Support two-column PDF rows ("EDUCATION   EXPERIENCE") & inline labels ("Skills: Python, SQL")
    const segments = rawLine.split(/\s{3,}|\s+\|\s+/);
    for (const seg of segments) {
      const cleaned = seg.trim().replace(/^[\s•\-*#]+/, '');
      if (!cleaned) continue;
      const beforeColon = cleaned.includes(':') ? cleaned.split(':')[0].trim() : '';
      const candidates = [cleaned.replace(/[:\-]+$/, '').trim()];
      if (beforeColon && beforeColon !== candidates[0]) candidates.push(beforeColon);
      for (const candidate of candidates) {
        if (!candidate || candidate.length > 44) continue;
        for (const [key, pattern] of Object.entries(HEADING_PATTERNS)) {
          if (pattern.test(candidate)) found.add(key);
        }
      }
    }
  }
  return found;
}

function hasLikelyNameHeader(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 6)) {
    if (line.length > 45 || /[@\d:;!?()]|http|www\.|chapter|invoice|certificate|job\s+description/i.test(line)) continue;
    const words = line.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z.\-']+$/.test(w))) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether extracted PDF/DOCX text represents a genuine resume/CV.
 * Accepts fresher and non-technical resumes while rejecting invoices,
 * certificates, books/papers, job descriptions, cover letters, and spam.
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

  // Reject garbled symbol dumps or repetitive word spam
  const meaningfulWords = words.filter((w) => /[A-Za-z0-9]{2,}/.test(w));
  const uniqueMeaningful = new Set(meaningfulWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean));
  if (meaningfulWords.length / Math.max(1, words.length) < 0.45 || uniqueMeaningful.size < 10) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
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
  if (words.length > 2200 && headingCount < 2) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const jdHits = JD_MARKERS.filter((re) => re.test(text)).length;
  if (jdHits >= 2 && !hasName && headingCount < 3) {
    return { valid: false, reason: RESUME_REJECTION_MESSAGE };
  }

  const coverHits = COVER_LETTER_MARKERS.filter((re) => re.test(text)).length;
  if (coverHits >= 2 && headingCount < 2) {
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
