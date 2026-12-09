import { describe, test } from 'node:test';
import assert from 'node:assert';
import { registerSchema, loginSchema, jobMatchSchema, improveSummarySchema, improveBulletSchema } from '../src/utils/validators.js';
import { validateResumeText, RESUME_REJECTION_MESSAGE } from '../src/utils/resumeValidator.js';
import { validateUploadedFileBuffer } from '../src/utils/fileSignature.js';

describe('validators', () => {
  test('register rejects bad email', () => {
    const { error } = registerSchema.validate({ name: 'A', email: 'bad', password: '123456' });
    assert.ok(error);
  });
  test('register accepts valid input', () => {
    const { error } = registerSchema.validate({ name: 'Jane Doe', email: 'jane@example.com', password: 'secret123' });
    assert.equal(error, undefined);
  });
  test('login requires password', () => {
    const { error } = loginSchema.validate({ email: 'a@b.com' });
    assert.ok(error);
  });
  test('job match requires 10+ char JD', () => {
    const { error } = jobMatchSchema.validate({ resumeId: 'x', jobDescription: 'short' });
    assert.ok(error);
    const ok = jobMatchSchema.validate({ resumeId: 'x', jobDescription: 'Python SQL' });
    assert.equal(ok.error, undefined);
  });
  test('improve summary and bullet validate 10+ trimmed chars', () => {
    assert.ok(improveSummarySchema.validate({ summary: 'too short' }).error);
    assert.equal(improveSummarySchema.validate({ summary: 'Python backend dev' }).error, undefined);
    assert.ok(improveBulletSchema.validate({ bullet: 'tiny' }).error);
    assert.equal(improveBulletSchema.validate({ bullet: 'Built APIs in Node' }).error, undefined);
  });
});

describe('resumeValidator', () => {
  test('accepts experienced resume', () => {
    const text = 'Alice Smith\nalice@example.com\n+1 555-222-3333\nSUMMARY\nPython Developer.\nEXPERIENCE\nAcme (2022-2026) Built Django APIs.\nSKILLS\nPython, Django, SQL\nEDUCATION\nB.Tech CS';
    assert.equal(validateResumeText(text).valid, true);
  });

  test('accepts fresher resume without experience', () => {
    const text = 'Rahul Verma\nrahul@example.com\n+91 9876543210\nOBJECTIVE\nSeeking entry-level role.\nEDUCATION\nB.Tech IT, CGPA 8.5\nPROJECTS\nLibrary app in Python and SQL.\nSKILLS\nPython, Java, SQL, Git';
    assert.equal(validateResumeText(text).valid, true);
  });

  test('rejects invoice with exact message', () => {
    const text = 'TAX INVOICE\nInvoice No: INV-101\nBill To: Acme\nSubtotal: $500\nGrand Total: $590\nEmail: billing@acme.com';
    const r = validateResumeText(text);
    assert.equal(r.valid, false);
    assert.equal(r.reason, RESUME_REJECTION_MESSAGE);
  });

  test('rejects certificate even with university and skill', () => {
    const text = 'Certificate of Completion\nThis is to certify that Priya Sharma has successfully completed Python Programming at ABC University. Contact: info@abc.edu';
    const r = validateResumeText(text);
    assert.equal(r.valid, false);
    assert.equal(r.reason, RESUME_REJECTION_MESSAGE);
  });

  test('rejects textbook chapter / lecture notes', () => {
    const text = 'Chapter 1: Introduction to Algorithms\nTable of Contents\nISBN 978-0-262-03384-8\nThis lecture notes summary covers university projects and skills in programming. All rights reserved. Figure 1: Tree structure.';
    const r = validateResumeText(text);
    assert.equal(r.valid, false);
    assert.equal(r.reason, RESUME_REJECTION_MESSAGE);
  });

  test('accepts two-column / non-IT accounting resume with month dates', () => {
    const text = 'Neha Kapoor\nneha@example.com | +91 9820011223\nEDUCATION   EXPERIENCE\nB.Com Honors, Delhi University\nAccounts Executive (Jan 2022 - Present)\nSkills: Tally, GST, Auditing, Excel, Taxation, Financial Modeling';
    assert.equal(validateResumeText(text).valid, true);
  });

  test('rejects job description, cover letter, and repeated-word spam', () => {
    const jd = 'Job Description\nAbout the role: We are looking for an engineer.\nWhat you will bring: Python, SQL, AWS. Salary range: $100k-$130k. Equal opportunity employer. Apply now. Contact hr@acme.com.';
    assert.equal(validateResumeText(jd).valid, false);

    const cover = 'Dear Hiring Manager,\nI am writing to apply for the Software Engineer opening. Please find attached my resume highlighting my Python and SQL background. Yours sincerely, Alex.';
    assert.equal(validateResumeText(cover).valid, false);

    const spam = 'python sql resume experience '.repeat(12);
    assert.equal(validateResumeText(spam).valid, false);
  });
});

describe('fileSignature', () => {
  test('accepts real PDF and DOCX magic bytes and rejects empty or spoofed files', () => {
    assert.equal(validateUploadedFileBuffer({ originalname: 'cv.pdf', mimetype: 'application/pdf', size: 100, buffer: Buffer.from('%PDF-1.4\n%content...') }).valid, true);
    assert.equal(validateUploadedFileBuffer({ originalname: 'cv.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 100, buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(32)]) }).valid, true);
    assert.equal(validateUploadedFileBuffer({ originalname: 'empty.pdf', mimetype: 'application/pdf', size: 0, buffer: Buffer.alloc(0) }).valid, false);
    assert.equal(validateUploadedFileBuffer({ originalname: 'spoofed.pdf', mimetype: 'application/pdf', size: 64, buffer: Buffer.from('not really a pdf document at all 1234567890') }).valid, false);
    assert.equal(validateUploadedFileBuffer({ originalname: 'cv.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 100, buffer: Buffer.alloc(32) }, { allowDocx: false }).valid, false);
  });
});
