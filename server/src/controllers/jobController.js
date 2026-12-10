import crypto from 'node:crypto';
import { Resume } from '../models/Resume.js';
import { JobMatch } from '../models/JobMatch.js';
import { aiFetch } from '../services/aiClient.js';
import { env } from '../config/env.js';
import { validateResumeText } from '../utils/resumeValidator.js';

function fallbackVerdict(score) {
  if (score >= 80) return 'Highly Eligible';
  if (score >= 60) return 'Eligible';
  if (score >= 40) return 'Partially Eligible';
  return 'Not Eligible';
}

export async function matchJob(req, res, next) {
  try {
    const { resumeId, jobTitle = '', jobDescription } = req.body;
    if (!/^[a-fA-F0-9]{24}$/.test(resumeId || '')) {
      return res.status(400).json({ success: false, error: { message: 'Invalid resumeId' } });
    }
    const resume = await Resume.findOne({ _id: resumeId, userId: req.user._id });
    if (!resume) return res.status(404).json({ success: false, error: { message: 'Resume not found' } });
    const resumeText = (resume.extractedText || '').trim();
    const jdText = (jobDescription || '').trim();
    if (!resumeText || resumeText.length < 50) {
      return res.status(422).json({ success: false, error: { message: 'Resume text is empty or not retained. Please upload your resume again.' } });
    }
    if (!jdText || jdText.length < 10) {
      return res.status(400).json({ success: false, error: { message: 'Job description is too short or empty.' } });
    }
    const validation = validateResumeText(resumeText);
    if (!validation.valid) return res.status(422).json({ success: false, error: { message: validation.reason } });

    const effectiveJd = jobTitle && !jdText.toLowerCase().includes(jobTitle.trim().toLowerCase())
      ? `${jobTitle.trim()}\n${jdText}`
      : jdText;

    const result = await aiFetch('/match-job', { body: { resume_text: resumeText, job_description: effectiveJd } });
    if (!result || typeof result.match_score !== 'number') {
      console.error('matchJob received unexpected AI payload:', result);
      return res.status(502).json({ success: false, error: { message: 'Job matching engine returned an invalid response.' } });
    }
    const retain = req.user.preferences?.retainResumeText ?? env.retainText;
    const eligibilityScore = result.eligibility_score ?? result.match_score;
    const verdict = result.verdict || fallbackVerdict(eligibilityScore);
    const mandatorySatisfied = result.mandatory_satisfied ?? result.matched_skills ?? [];
    const mandatoryMissing = result.mandatory_missing ?? result.missing_skills ?? [];
    const experienceMatch = result.experience_match || { required: 'Not specified in JD', candidate: 'Not stated in resume', status: 'not specified', score: 100 };
    const educationMatch = result.education_match || { required: 'Not specified in JD', candidate: 'Not stated in resume', status: 'not specified', score: 100 };
    const scoreExplanation = result.score_explanation || `Overall match is ${result.match_score}% and eligibility is ${eligibilityScore}% (${verdict}).`;

    const doc = await JobMatch.create({
      userId: req.user._id,
      resumeId: resume._id,
      jobTitle,
      jobDescriptionHash: crypto.createHash('sha256').update(jobDescription).digest('hex'),
      jobDescriptionExcerpt: retain ? jobDescription.slice(0, 2000) : jobDescription.slice(0, 300),
      matchScore: result.match_score,
      eligibilityScore,
      verdict,
      scoreExplanation,
      matchedSkills: result.matched_skills,
      missingSkills: result.missing_skills,
      mandatorySatisfied,
      mandatoryMissing,
      experienceMatch,
      educationMatch,
      missingKeywords: result.missing_keywords,
      recommendations: result.recommendations
    });
    res.status(201).json({
      success: true,
      data: {
        match: doc,
        raw: {
          ...result,
          eligibility_score: eligibilityScore,
          verdict,
          score_explanation: scoreExplanation,
          mandatory_satisfied: mandatorySatisfied,
          mandatory_missing: mandatoryMissing,
          experience_match: experienceMatch,
          education_match: educationMatch
        }
      }
    });
  } catch (e) { next(e); }
}

export async function listMatches(req, res, next) {
  try {
    const items = await JobMatch.find({ userId: req.user._id }).sort({ createdAt: -1 }).populate('resumeId', 'title originalFilename').lean();
    res.json({ success: true, data: { matches: items } });
  } catch (e) { next(e); }
}

export async function getMatch(req, res, next) {
  try {
    const m = await JobMatch.findOne({ _id: req.params.id, userId: req.user._id }).populate('resumeId', 'title originalFilename').lean();
    if (!m) return res.status(404).json({ success: false, error: { message: 'Match not found' } });
    res.json({ success: true, data: { match: m } });
  } catch (e) { next(e); }
}

export async function deleteMatch(req, res, next) {
  try {
    const m = await JobMatch.findOneAndDelete({ _id: req.params.id, userId: req.user._id }).lean();
    if (!m) return res.status(404).json({ success: false, error: { message: 'Match not found' } });
    res.json({ success: true, data: { id: String(m._id) } });
  } catch (e) { next(e); }
}
