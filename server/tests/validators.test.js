import { describe, test } from 'node:test';
import assert from 'node:assert';
import { registerSchema, loginSchema, jobMatchSchema } from '../src/utils/validators.js';
import { validateResumeText, RESUME_REJECTION_MESSAGE } from '../src/utils/resumeValidator.js';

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
  test('job match requires 50+ char JD', () => {
    const { error } = jobMatchSchema.validate({ resumeId: 'x', jobDescription: 'short' });
    assert.ok(error);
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
});
