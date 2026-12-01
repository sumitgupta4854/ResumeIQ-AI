import { Resume } from '../models/Resume.js';
import { Analysis } from '../models/Analysis.js';
import { GuestUsage } from '../models/GuestUsage.js';
import { aiFetch } from '../services/aiClient.js';
import { validateResumeText } from '../utils/resumeValidator.js';

const FREE_ATS_LIMIT = 5;

async function getAtsUsageInfo(req) {
  if (!req.isGuest) {
    return { authenticated: true, freeLimit: FREE_ATS_LIMIT, used: 0, remaining: null };
  }
  const record = await GuestUsage.findOne({ guestId: req.guestId }).lean();
  const used = record?.atsAnalysesUsed || 0;
  return {
    authenticated: false,
    freeLimit: FREE_ATS_LIMIT,
    used,
    remaining: Math.max(0, FREE_ATS_LIMIT - used)
  };
}

function ownerFilter(req) {
  if (req.isGuest) return { guestId: req.guestId };
  const or = [{ userId: req.user._id }];
  if (req.guestId) or.push({ guestId: req.guestId });
  return or.length === 1 ? or[0] : { $or: or };
}

export async function getAtsUsage(req, res, next) {
  try {
    const usage = await getAtsUsageInfo(req);
    res.json({ success: true, data: usage });
  } catch (e) { next(e); }
}

export async function analyzeResume(req, res, next) {
  try {
    if (req.isGuest) {
      const usage = await getAtsUsageInfo(req);
      if (usage.used >= FREE_ATS_LIMIT) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FREE_LIMIT_REACHED',
            section: 'ats',
            message: 'You have used all 5 free resume analyses. Please sign up or log in to continue.',
            used: usage.used,
            freeLimit: FREE_ATS_LIMIT,
            remaining: 0
          }
        });
      }
    }

    const resume = await Resume.findOne({ _id: req.params.resumeId, ...ownerFilter(req) });
    if (!resume) return res.status(404).json({ success: false, error: { message: 'Resume not found' } });
    if (!resume.extractedText || resume.extractedText.trim().length < 50) {
      return res.status(422).json({ success: false, error: { message: 'No retained text for this resume (retention disabled or empty). Re-upload with text retention enabled.' } });
    }
    const validation = validateResumeText(resume.extractedText);
    if (!validation.valid) {
      return res.status(422).json({ success: false, error: { message: validation.reason } });
    }
    const result = await aiFetch('/analyze-resume', { body: { text: resume.extractedText }, timeoutMs: 90000 });
    const doc = await Analysis.create({
      userId: req.user ? req.user._id : null,
      guestId: req.isGuest ? req.guestId : null,
      resumeId: resume._id,
      overallScore: result.overall_score,
      categoryScores: result.category_scores,
      skills: result.skills,
      skillsByCategory: result.skills_by_category,
      strengths: result.strengths,
      weaknesses: result.weaknesses,
      recommendations: result.recommendations,
      atsFindings: result.ats_findings,
      sectionFeedback: result.section_feedback,
      keywordCoverage: result.keyword_coverage,
      analysisMethod: result.analysis_method
    });

    if (req.isGuest) {
      await GuestUsage.findOneAndUpdate(
        { guestId: req.guestId },
        { $inc: { atsAnalysesUsed: 1 }, $set: { updatedAt: new Date() } },
        { upsert: true, new: true }
      );
    }

    const usage = await getAtsUsageInfo(req);
    res.status(201).json({ success: true, data: { analysis: doc, raw: result, usage } });
  } catch (e) { next(e); }
}

export async function getAnalysis(req, res, next) {
  try {
    const a = await Analysis.findOne({ _id: req.params.id, ...ownerFilter(req) }).lean();
    if (!a) return res.status(404).json({ success: false, error: { message: 'Analysis not found' } });
    res.json({ success: true, data: { analysis: a } });
  } catch (e) { next(e); }
}

export async function history(req, res, next) {
  try {
    const items = await Analysis.find({ userId: req.user._id }).sort({ createdAt: -1 }).populate('resumeId', 'title originalFilename createdAt').lean();
    res.json({ success: true, data: { history: items } });
  } catch (e) { next(e); }
}

export async function deleteAnalysis(req, res, next) {
  try {
    const deleted = await Analysis.findOneAndDelete({ _id: req.params.id, userId: req.user._id }).lean();
    if (!deleted) return res.status(404).json({ success: false, error: { message: 'Analysis not found' } });
    res.json({ success: true, data: { id: String(deleted._id) } });
  } catch (e) { next(e); }
}
