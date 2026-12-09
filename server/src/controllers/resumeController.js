import path from 'node:path';
import { Resume } from '../models/Resume.js';
import { Analysis } from '../models/Analysis.js';
import { JobMatch } from '../models/JobMatch.js';
import { env } from '../config/env.js';
import { aiFetch, aiStream } from '../services/aiClient.js';
import { validateResumeText } from '../utils/resumeValidator.js';
import { validateUploadedFileBuffer } from '../utils/fileSignature.js';

function writeNdjson(res, payload) {
  res.write(`${JSON.stringify(payload)}\n`);
}

export async function warmupResumeEngine(req, res) {
  try {
    const warm = await aiFetch('/warmup', { method: 'GET', timeoutMs: 25000 }).catch(() => ({ warm: false }));
    res.json({ success: true, data: { warm: Boolean(warm?.warm) } });
  } catch {
    res.json({ success: true, data: { warm: false } });
  }
}

export async function uploadResume(req, res, next) {
  const isStream = req.query.stream === '1' || req.query.stream === 'true';
  try {
    if (!req.file) {
      if (isStream) {
        res.status(400).setHeader('Content-Type', 'application/x-ndjson');
        writeNdjson(res, { stage: 'error', statusCode: 400, message: 'No file uploaded. Attach a PDF or DOCX.' });
        return res.end();
      }
      return res.status(400).json({ success: false, error: { message: 'No file uploaded. Attach a PDF or DOCX.' } });
    }

    const sigCheck = validateUploadedFileBuffer(req.file, { allowDocx: true });
    if (!sigCheck.valid) {
      if (isStream) {
        res.status(sigCheck.status).setHeader('Content-Type', 'application/x-ndjson');
        writeNdjson(res, { stage: 'error', statusCode: sigCheck.status, message: sigCheck.message });
        return res.end();
      }
      return res.status(sigCheck.status).json({ success: false, error: { message: sigCheck.message } });
    }

    const ext = sigCheck.ext;
    let extracted;

    if (isStream) {
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-cache');
      writeNdjson(res, { stage: 'loading_engine' });

      extracted = await aiStream('/extract-text-stream', {
        body: { filename: req.file.originalname, file_base64: req.file.buffer.toString('base64') },
        onEvent: (evt) => {
          if (evt.stage === 'loading_engine' || evt.stage === 'extracting') {
            writeNdjson(res, evt);
          }
        }
      });
      writeNdjson(res, { stage: 'analyzing' });
    } else {
      // Keep the upload in memory; serverless filesystems may be read-only.
      extracted = await aiFetch('/extract-text', {
        body: { filename: req.file.originalname, file_base64: req.file.buffer.toString('base64') }
      });
    }

    const text = (extracted?.text || '').slice(0, 100000);
    if (!text || text.trim().length < 50) {
      const msg = 'Could not extract readable text. File may be scanned, encrypted, corrupt, or empty.';
      if (isStream) {
        writeNdjson(res, { stage: 'error', statusCode: 422, message: msg });
        return res.end();
      }
      return res.status(422).json({ success: false, error: { message: msg } });
    }
    const validation = validateResumeText(text);
    if (!validation.valid) {
      if (isStream) {
        writeNdjson(res, { stage: 'error', statusCode: 422, message: validation.reason });
        return res.end();
      }
      return res.status(422).json({ success: false, error: { message: validation.reason } });
    }

    const retain = req.user ? (req.user.preferences?.retainResumeText ?? env.retainText) : true;
    const resume = await Resume.create({
      userId: req.user ? req.user._id : null,
      guestId: req.isGuest ? req.guestId : null,
      title: path.basename(req.file.originalname, path.extname(req.file.originalname)).slice(0, 120),
      originalFilename: req.file.originalname,
      fileType: ext,
      fileSize: req.file.size,
      extractedText: retain ? text : '',
      textRetained: retain
    });

    const payload = { success: true, data: { resume, preview: text.slice(0, 2000), method: extracted?.method } };
    if (isStream) {
      writeNdjson(res, { stage: 'done', payload });
      return res.end();
    }
    res.status(201).json(payload);
  } catch (e) {
    if (isStream) {
      if (!res.headersSent) {
        res.status(e.status || 422).setHeader('Content-Type', 'application/x-ndjson');
      }
      writeNdjson(res, { stage: 'error', statusCode: e.status || 422, message: e.message || 'Upload failed' });
      return res.end();
    }
    next(e);
  }
}

export async function listResumes(req, res, next) {
  try {
    const items = await Resume.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: { resumes: items.map(r => ({ ...r, extractedText: undefined })) } });
  } catch (e) { next(e); }
}

export async function getResume(req, res, next) {
  try {
    const r = await Resume.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!r) return res.status(404).json({ success: false, error: { message: 'Resume not found' } });
    res.json({ success: true, data: { resume: r } });
  } catch (e) { next(e); }
}

export async function deleteResume(req, res, next) {
  try {
    const r = await Resume.findOne({ _id: req.params.id, userId: req.user._id });
    if (!r) return res.status(404).json({ success: false, error: { message: 'Resume not found' } });
    await Analysis.deleteMany({ resumeId: r._id, userId: req.user._id });
    await JobMatch.deleteMany({ resumeId: r._id, userId: req.user._id });
    await r.deleteOne();
    res.json({ success: true, data: { message: 'Resume and related reports deleted' } });
  } catch (e) { next(e); }
}
