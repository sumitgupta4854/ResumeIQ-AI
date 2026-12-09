import { User } from '../models/User.js';
import { Resume } from '../models/Resume.js';
import { CandidateResume } from '../models/CandidateResume.js';
import { CandidateScreening } from '../models/CandidateScreening.js';
import { GuestUsage } from '../models/GuestUsage.js';
import { aiFetch, aiStream } from '../services/aiClient.js';
import { validateResumeText } from '../utils/resumeValidator.js';
import { validateUploadedFileBuffer } from '../utils/fileSignature.js';

const FREE_GUEST_LIMIT = 5;

async function getUsageInfo(req) {
  if (!req.isGuest) {
    return { authenticated: true, freeLimit: FREE_GUEST_LIMIT, used: 0, remaining: null };
  }
  const record = await GuestUsage.findOne({ guestId: req.guestId }).lean();
  const used = record?.analysesUsed || 0;
  return {
    authenticated: false,
    freeLimit: FREE_GUEST_LIMIT,
    used,
    remaining: Math.max(0, FREE_GUEST_LIMIT - used)
  };
}

export async function getCandidateUsage(req, res, next) {
  try {
    const usage = await getUsageInfo(req);
    res.json({ success: true, data: usage });
  } catch (e) { next(e); }
}

export async function listUploadedCandidateResumes(req, res, next) {
  try {
    const docs = await CandidateResume.find({ ownerKey: { $in: req.ownerKeys } })
      .select('filename sizeBytes mimeType createdAt')
      .sort({ createdAt: -1 })
      .lean();
    res.json({
      success: true,
      data: {
        resumes: docs.map((d) => ({
          id: String(d._id),
          filename: d.filename,
          sizeBytes: d.sizeBytes,
          mimeType: d.mimeType,
          status: 'ready',
          createdAt: d.createdAt
        }))
      }
    });
  } catch (e) { next(e); }
}

export async function uploadCandidateResumes(req, res, next) {
  const isStream = req.query.stream === '1' || req.query.stream === 'true';
  try {
    const files = req.files || [];
    if (!files.length) {
      if (isStream) {
        res.status(400).setHeader('Content-Type', 'application/x-ndjson');
        res.write(`${JSON.stringify({ stage: 'error', statusCode: 400, message: 'Please upload at least one PDF resume.' })}\n`);
        return res.end();
      }
      return res.status(400).json({ success: false, error: { message: 'Please upload at least one PDF resume.' } });
    }

    if (isStream) {
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-cache');
      res.write(`${JSON.stringify({ stage: 'loading_engine' })}\n`);
    }

    const uploaded = [];
    const failed = [];

    for (let fileIdx = 0; fileIdx < files.length; fileIdx++) {
      const file = files[fileIdx];
      try {
        const sigCheck = validateUploadedFileBuffer(file, { allowDocx: false });
        if (!sigCheck.valid) {
          failed.push({ filename: file.originalname, error: sigCheck.message });
          continue;
        }
        let extracted;
        if (isStream) {
          extracted = await aiStream('/extract-text-stream', {
            body: {
              filename: file.originalname,
              file_base64: file.buffer.toString('base64')
            },
            timeoutMs: 45000,
            onEvent: (evt) => {
              if (evt.stage === 'extracting') {
                const filePages = Math.max(1, evt.totalPages || 1);
                const frac = (evt.pagesDone || 1) / filePages;
                const totalSteps = Math.max(1, files.length * filePages);
                const doneSteps = Math.max(1, Math.round((fileIdx + frac) * filePages));
                res.write(`${JSON.stringify({ stage: 'extracting', pagesDone: doneSteps, totalPages: totalSteps })}\n`);
              } else if (evt.stage === 'loading_engine' && fileIdx === 0) {
                res.write(`${JSON.stringify(evt)}\n`);
              }
            }
          });
          res.write(`${JSON.stringify({ stage: 'analyzing' })}\n`);
        } else {
          extracted = await aiFetch('/extract-text', {
            body: {
              filename: file.originalname,
              file_base64: file.buffer.toString('base64')
            },
            timeoutMs: 30000
          });
        }
        const text = (extracted?.text || '').trim();
        const validation = validateResumeText(text);
        if (!validation.valid) {
          failed.push({ filename: file.originalname, error: validation.reason });
          continue;
        }
        const doc = await CandidateResume.create({
          ownerKey: req.ownerKey,
          filename: file.originalname,
          sizeBytes: file.size,
          mimeType: file.mimetype || 'application/pdf',
          extractedText: text,
          pdfData: file.buffer
        });
        uploaded.push({
          id: String(doc._id),
          filename: doc.filename,
          sizeBytes: doc.sizeBytes,
          mimeType: doc.mimeType,
          status: 'ready',
          createdAt: doc.createdAt
        });
      } catch (err) {
        failed.push({ filename: file.originalname, error: err?.message || 'Failed to parse PDF' });
      }
    }

    const payload = {
      success: uploaded.length > 0,
      data: { uploaded, failed },
      ...(uploaded.length === 0 ? { error: { message: failed[0]?.error || 'No valid PDFs could be processed.' } } : {})
    };
    if (isStream) {
      if (uploaded.length === 0) {
        res.write(`${JSON.stringify({ stage: 'error', statusCode: 422, message: payload.error.message })}\n`);
      } else {
        res.write(`${JSON.stringify({ stage: 'done', payload })}\n`);
      }
      return res.end();
    }

    res.status(uploaded.length ? 201 : 422).json(payload);
  } catch (e) {
    if (isStream) {
      if (!res.headersSent) {
        res.status(e.status || 422).setHeader('Content-Type', 'application/x-ndjson');
      }
      res.write(`${JSON.stringify({ stage: 'error', statusCode: e.status || 422, message: e.message || 'Upload failed' })}\n`);
      return res.end();
    }
    next(e);
  }
}

export async function getUploadedCandidatePdf(req, res, next) {
  try {
    const doc = await CandidateResume.findOne({ _id: req.params.id, ownerKey: { $in: req.ownerKeys } }).lean();
    if (!doc || !doc.pdfData) {
      return res.status(404).json({ success: false, error: { message: 'Resume PDF not found.' } });
    }
    const isDownload = req.query.download === '1' || req.query.download === 'true';
    const safeName = (doc.filename || 'candidate_resume.pdf').replace(/[^\w.\- ]+/g, '_');
    const buf = Buffer.isBuffer(doc.pdfData) ? doc.pdfData : Buffer.from(doc.pdfData.buffer || doc.pdfData);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('Content-Length', String(buf.length));
    res.send(buf);
  } catch (e) { next(e); }
}

export async function deleteUploadedCandidateResume(req, res, next) {
  try {
    const deleted = await CandidateResume.findOneAndDelete({
      _id: req.params.id,
      ownerKey: { $in: req.ownerKeys }
    }).lean();
    if (!deleted) {
      return res.status(404).json({ success: false, error: { message: 'Resume not found.' } });
    }
    res.json({ success: true, data: { id: String(deleted._id) } });
  } catch (e) { next(e); }
}

export async function screenUploadedCandidates(req, res, next) {
  try {
    if (req.isGuest) {
      const usage = await getUsageInfo(req);
      if (usage.used >= FREE_GUEST_LIMIT) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FREE_LIMIT_REACHED',
            message: 'You have used all 5 free guest analyses. Please sign up or log in to continue.',
            used: usage.used,
            freeLimit: FREE_GUEST_LIMIT
          }
        });
      }
    }

    const {
      jobTitle,
      requiredSkills = [],
      requiredExperience = '',
      education = '',
      preferredLocation = '',
      additionalRequirements = '',
      candidatesRequired = 5,
      resumeIds
    } = req.body;

    const query = { ownerKey: { $in: req.ownerKeys } };
    if (Array.isArray(resumeIds) && resumeIds.length > 0) {
      query._id = { $in: resumeIds };
    }
    const docs = await CandidateResume.find(query).select('filename sizeBytes extractedText').lean();
    if (!docs.length) {
      return res.status(400).json({
        success: false,
        error: { message: 'Please upload at least one candidate PDF resume before screening.' }
      });
    }

    const skillsList = Array.isArray(requiredSkills)
      ? requiredSkills
      : String(requiredSkills || '').split(',').map((s) => s.trim()).filter(Boolean);

    const payloadResumes = docs.map((d) => ({
      id: String(d._id),
      filename: d.filename,
      text: (d.extractedText || '').slice(0, 20000)
    }));

    let ai;
    try {
      ai = await aiFetch('/screen-candidates', {
        body: {
          job_title: jobTitle,
          required_skills: skillsList,
          required_experience: requiredExperience || '',
          education: education || '',
          preferred_location: preferredLocation || '',
          additional_requirements: additionalRequirements || '',
          candidates_required: Number(candidatesRequired) || 5,
          resumes: payloadResumes
        },
        timeoutMs: 90000
      });
    } catch (aiErr) {
      if (aiErr?.status !== 404) throw aiErr;
      // Fallback when remote AI service only exposes /match-candidates
      let combinedReq = [
        jobTitle ? `Role: ${jobTitle}` : '',
        skillsList.length ? `Skills: ${skillsList.join(', ')}` : '',
        requiredExperience ? `Experience: ${requiredExperience}` : '',
        education ? `Education: ${education}` : '',
        preferredLocation ? `Location: ${preferredLocation}` : '',
        additionalRequirements || ''
      ].filter(Boolean).join('. ').slice(0, 20000);
      if (combinedReq.length < 10) {
        combinedReq = `Looking for ${combinedReq || 'qualified'} candidate`;
      }
      const legacy = await aiFetch('/match-candidates', {
        body: { requirements: combinedReq, resumes: payloadResumes },
        timeoutMs: 90000
      });
      const docMap = new Map(docs.map((d) => [String(d._id), d]));
      const limit = Math.max(1, Math.min(Number(candidatesRequired) || 5, (legacy.candidates || []).length));
      ai = {
        requirements: legacy.requirements,
        total_analyzed: docs.length,
        returned_count: limit,
        method: legacy.method,
        candidates: (legacy.candidates || []).slice(0, limit).map((c, idx) => {
          const d = docMap.get(String(c.id));
          const p = c.profile || {};
          const rawName = (d?.filename || 'Candidate').replace(/\.pdf$/i, '').replace(/[_\-]+/g, ' ').trim();
          return {
            id: c.id,
            rank: idx + 1,
            filename: d?.filename || 'resume.pdf',
            name: rawName || 'Candidate',
            contact: {},
            job_title: p.job_title || null,
            experience_years: p.experience_years ?? null,
            skills: p.skills || [],
            education: p.degree || p.education || null,
            education_level: p.education || null,
            location: p.location || null,
            match_score: c.match_score ?? 0,
            breakdown: c.breakdown || {},
            notes: c.notes || {},
            matched_skills: c.matched_skills || [],
            missing_skills: c.missing_skills || [],
            strengths: (c.matched_skills || []).length ? [`Matches skills: ${c.matched_skills.slice(0, 5).join(', ')}`] : ['Relevant resume content'],
            weaknesses: (c.missing_skills || []).length ? [`Missing skills: ${c.missing_skills.slice(0, 5).join(', ')}`] : [],
            selection_reason: `Ranked #${idx + 1} with ${c.match_score ?? 0}% overall match.`
          };
        })
      };
    }

    if (req.isGuest) {
      await GuestUsage.findOneAndUpdate(
        { guestId: req.guestId },
        { $inc: { analysesUsed: 1 }, $set: { updatedAt: new Date() } },
        { upsert: true, new: true }
      );
    }

    const usage = await getUsageInfo(req);
    const docById = new Map(docs.map((d) => [String(d._id), d]));

    const candidates = (ai.candidates || []).map((c) => {
      const doc = docById.get(String(c.id));
      return {
        ...c,
        sizeBytes: doc?.sizeBytes ?? null
      };
    });

    if (req.user) {
      await CandidateScreening.create({
        userId: req.user._id,
        jobTitle,
        requirements: ai.requirements || { job_title: jobTitle, skills: skillsList, required_experience: requiredExperience, education, preferred_location: preferredLocation, candidates_required: candidatesRequired },
        uploadedFilenames: docs.map((d) => d.filename),
        totalAnalyzed: ai.total_analyzed ?? docs.length,
        returnedCount: ai.returned_count ?? candidates.length,
        candidates,
        method: ai.method || ''
      });
    }

    res.json({
      success: true,
      data: {
        requirements: ai.requirements,
        totalAnalyzed: ai.total_analyzed ?? docs.length,
        returnedCount: ai.returned_count ?? candidates.length,
        candidates,
        method: ai.method,
        usage
      }
    });
  } catch (e) { next(e); }
}

export async function listScreeningHistory(req, res, next) {
  try {
    const items = await CandidateScreening.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data: { screenings: items } });
  } catch (e) { next(e); }
}

export async function getScreeningHistoryItem(req, res, next) {
  try {
    const item = await CandidateScreening.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!item) return res.status(404).json({ success: false, error: { message: 'Screening history not found' } });
    res.json({ success: true, data: { screening: item } });
  } catch (e) { next(e); }
}

export async function deleteScreeningHistoryItem(req, res, next) {
  try {
    const item = await CandidateScreening.findOneAndDelete({ _id: req.params.id, userId: req.user._id }).lean();
    if (!item) return res.status(404).json({ success: false, error: { message: 'Screening history not found' } });
    res.json({ success: true, data: { id: String(item._id) } });
  } catch (e) { next(e); }
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || 'C';
}

// Search the real candidate pool (any user with a retained-text resume) via the AI service.
export async function searchCandidates(req, res, next) {
  try {
    const { requirements } = req.body;

    // Candidate pool: every other user's resumes (exclude the searcher themselves).
    const poolUsers = await User.find({ _id: { $ne: req.user._id } }).select('name email').lean();
    const userIds = poolUsers.map((u) => u._id);
    const resumes = await Resume.find({ userId: { $in: userIds } })
      .select('userId title extractedText createdAt')
      .lean();
    const usable = resumes.filter((r) => (r.extractedText || '').trim().length >= 50);
    if (!usable.length) {
      return res.json({ success: true, data: { requirements: null, candidates: [], poolSize: 0 } });
    }

    const payload = usable.map((r) => ({
      id: String(r._id),
      user_id: String(r.userId),
      title: r.title || '',
      text: r.extractedText
    }));
    const ai = await aiFetch('/match-candidates', { body: { requirements, resumes: payload }, timeoutMs: 90000 });

    const userById = new Map(poolUsers.map((u) => [String(u._id), u]));
    const resumeById = new Map(usable.map((r) => [String(r._id), r]));
    const shortlisted = new Set((req.user.shortlistedCandidates || []).map(String));

    // Keep the best-matching resume per candidate.
    const best = new Map();
    for (const c of ai.candidates || []) {
      const uid = String(c.user_id || resumeById.get(String(c.id))?.userId || '');
      if (!uid) continue;
      const current = best.get(uid);
      if (!current || c.match_score > current.match_score) best.set(uid, c);
    }

    const candidates = [...best.values()]
      .sort((a, b) => b.match_score - a.match_score)
      .map((c) => {
        const uid = String(c.user_id);
        const user = userById.get(uid) || {};
        const resume = resumeById.get(String(c.id)) || {};
        const profile = c.profile || {};
        return {
          userId: uid,
          name: user.name || 'Candidate',
          email: user.email || '',
          avatar: initials(user.name || ''),
          jobTitle: profile.job_title || 'Candidate',
          skills: profile.skills || [],
          skillsByCategory: profile.skills_by_category || {},
          experienceYears: profile.experience_years ?? null,
          education: profile.education || '',
          degree: profile.degree || '',
          location: profile.location || '',
          summary: profile.summary || '',
          resume: {
            id: String(c.id),
            title: resume.title || 'Resume',
            preview: (resume.extractedText || '').slice(0, 600)
          },
          matchScore: c.match_score,
          breakdown: c.breakdown || {},
          notes: c.notes || {},
          matchedSkills: c.matched_skills || [],
          missingSkills: c.missing_skills || [],
          shortlisted: shortlisted.has(uid)
        };
      });

    res.json({ success: true, data: { requirements: ai.requirements, candidates, poolSize: usable.length, method: ai.method } });
  } catch (e) { next(e); }
}

// Toggle a candidate in the recruiter's shortlist (stored on the existing User model).
export async function toggleShortlist(req, res, next) {
  try {
    const { userId } = req.params;
    if (String(userId) === String(req.user._id)) {
      return res.status(400).json({ success: false, error: { message: 'You cannot shortlist yourself.' } });
    }
    const candidate = await User.findOne({ _id: userId }).select('_id').lean();
    if (!candidate) return res.status(404).json({ success: false, error: { message: 'Candidate not found' } });

    const list = (req.user.shortlistedCandidates || []).map(String);
    const idx = list.indexOf(String(userId));
    let shortlisted;
    if (idx >= 0) { list.splice(idx, 1); shortlisted = false; } else { list.push(String(userId)); shortlisted = true; }
    req.user.shortlistedCandidates = list;
    await req.user.save();
    res.json({ success: true, data: { shortlisted, count: list.length } });
  } catch (e) { next(e); }
}

export async function listShortlisted(req, res, next) {
  try {
    const ids = req.user.shortlistedCandidates || [];
    if (!ids.length) return res.json({ success: true, data: { candidates: [] } });
    const users = await User.find({ _id: { $in: ids } }).select('name email').lean();
    const resumes = await Resume.find({ userId: { $in: ids } }).select('userId title').sort({ createdAt: -1 }).lean();
    const latestResume = new Map();
    for (const r of resumes) {
      const key = String(r.userId);
      if (!latestResume.has(key)) latestResume.set(key, r.title);
    }
    const order = ids.map(String);
    const candidates = users
      .sort((a, b) => order.indexOf(String(a._id)) - order.indexOf(String(b._id)))
      .map((u) => ({
        userId: String(u._id),
        name: u.name,
        email: u.email,
        avatar: initials(u.name),
        resumeTitle: latestResume.get(String(u._id)) || '',
        shortlisted: true
      }));
    res.json({ success: true, data: { candidates } });
  } catch (e) { next(e); }
}

// Full retained resume text for the Download Resume / View Profile actions.
export async function getCandidateResume(req, res, next) {
  try {
    const { userId } = req.params;
    const resume = await Resume.findOne({ userId }).sort({ createdAt: -1 }).select('title extractedText originalFilename').lean();
    if (!resume || !resume.extractedText) {
      return res.status(404).json({ success: false, error: { message: 'No resume available for this candidate' } });
    }
    const user = await User.findById(userId).select('name').lean();
    const safeName = (user?.name || 'candidate').replace(/[^\w]+/g, '_');
    res.json({
      success: true,
      data: {
        filename: `${safeName}_resume.txt`,
        title: resume.title,
        text: resume.extractedText
      }
    });
  } catch (e) { next(e); }
}
