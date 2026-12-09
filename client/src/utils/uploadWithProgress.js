import api from '../services/api.js';
import { errMsg } from '../context/ToastContext.jsx';

export const ACTIVE_UPLOAD_STATUSES = [
  'uploading',
  'loading',
  'extracting',
  'analyzing',
  'processing',
  'validating'
];

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `~${Math.ceil(seconds)}s left`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return `~${m}m ${s}s left`;
}

function makeHttpError(status, message, data) {
  const err = new Error(message || 'Upload failed');
  err.response = { status, data: data || { error: { message: err.message } } };
  return err;
}

/**
 * Uploads FormData and streams real backend stage/page progress:
 *   Uploading (0-40%) -> Loading PDF engine (42-45%) -> Extracting (pagesDone/totalPages, 45-80%)
 *   -> Analyzing (capped at 95%) -> Done (100% only after real result arrives).
 */
export function uploadFormDataWithProgress({
  url,
  formData,
  filename,
  onStateChange
}) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const base = (api.defaults.baseURL || '').replace(/\/$/, '');
    const sep = url.includes('?') ? '&' : '?';
    const targetUrl = `${base}${url}${sep}stream=1`;

    const xhr = new XMLHttpRequest();
    xhr.open('POST', targetUrl, true);
    xhr.withCredentials = true;
    xhr.timeout = 90000;

    const token = localStorage.getItem('resumeiq_token');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const guestToken = localStorage.getItem('resumeiq_guest_token');
    if (guestToken) xhr.setRequestHeader('X-Guest-Token', guestToken);

    let lastPercent = 0;
    let parsedOffset = 0;
    let lineBuffer = '';
    let streamDonePayload = null;
    let streamError = null;
    let settled = false;

    const emit = (patch) => {
      const nextPct = patch.status === 'completed'
        ? 100
        : patch.status === 'error'
          ? 0
          : Math.min(95, Math.max(lastPercent, patch.percent ?? lastPercent));
      if (patch.status !== 'error') lastPercent = nextPct;
      onStateChange({
        status: patch.status || 'uploading',
        stage: patch.stage || '',
        percent: nextPct,
        pagesDone: patch.pagesDone || 0,
        totalPages: patch.totalPages || 0,
        etaText: patch.etaText || '',
        filename,
        error: patch.error || ''
      });
    };

    const fail = (statusCode, message, rawData) => {
      if (settled) return;
      settled = true;
      const err = makeHttpError(statusCode || 422, message, rawData);
      const friendly = errMsg(err, message || 'Upload failed');
      onStateChange({
        status: 'error',
        stage: 'Error',
        percent: 0,
        etaText: '',
        filename,
        error: friendly
      });
      reject(err);
    };

    const handleStreamEvent = (evt) => {
      if (!evt || typeof evt !== 'object') return;
      if (evt.stage === 'loading_engine') {
        emit({ status: 'loading', stage: 'Loading PDF engine', percent: 45 });
      } else if (evt.stage === 'extracting') {
        const pagesDone = Number(evt.pagesDone) || 0;
        const totalPages = Math.max(1, Number(evt.totalPages) || 1);
        const extractPct = 45 + Math.round((pagesDone / totalPages) * 35);
        emit({
          status: 'extracting',
          stage: 'Extracting',
          percent: Math.min(95, extractPct),
          pagesDone,
          totalPages
        });
      } else if (evt.stage === 'analyzing') {
        emit({ status: 'analyzing', stage: 'Analyzing', percent: 95 });
      } else if (evt.stage === 'done') {
        streamDonePayload = evt.payload;
      } else if (evt.stage === 'error') {
        streamError = evt;
      }
    };

    const consumeNdjsonChunk = (flush = false) => {
      const text = xhr.responseText || '';
      if (text.length > parsedOffset) {
        lineBuffer += text.slice(parsedOffset);
        parsedOffset = text.length;
      }
      let idx;
      while ((idx = lineBuffer.indexOf('\n')) !== -1) {
        const rawLine = lineBuffer.slice(0, idx).trim();
        lineBuffer = lineBuffer.slice(idx + 1);
        if (!rawLine) continue;
        try {
          handleStreamEvent(JSON.parse(rawLine));
        } catch {
          // Ignore malformed partial chunk lines until complete
        }
      }
      if (flush && lineBuffer.trim()) {
        try {
          handleStreamEvent(JSON.parse(lineBuffer.trim()));
        } catch {
          // Handled by fallback JSON parsing in onload
        }
        lineBuffer = '';
      }
    };

    emit({ status: 'uploading', stage: 'Uploading', percent: 0 });

    xhr.upload.onprogress = (evt) => {
      const total = evt.total || 0;
      const loaded = evt.loaded || 0;
      if (!total) return;

      const uploadRatio = Math.min(1, loaded / total);
      const percent = Math.min(40, Math.round(uploadRatio * 40));
      const elapsedSec = (Date.now() - startTime) / 1000;
      let etaText = '';
      if (elapsedSec >= 0.3 && loaded > 0 && uploadRatio < 1) {
        const speed = loaded / elapsedSec;
        if (speed > 0) etaText = formatEta((total - loaded) / speed);
      }
      emit({ status: 'uploading', stage: 'Uploading', percent, etaText });
    };

    xhr.upload.onload = () => {
      emit({ status: 'loading', stage: 'Loading PDF engine', percent: Math.max(lastPercent, 42) });
    };

    xhr.onprogress = () => {
      const contentType = xhr.getResponseHeader('content-type') || '';
      if (contentType.includes('application/x-ndjson')) {
        consumeNdjsonChunk(false);
        if (streamError) {
          fail(streamError.statusCode || 422, streamError.message);
        }
      }
    };

    xhr.onload = () => {
      const gt = xhr.getResponseHeader('x-guest-token');
      if (gt) localStorage.setItem('resumeiq_guest_token', gt);

      if (xhr.status === 401 && !window.location.pathname.includes('/login')) {
        localStorage.removeItem('resumeiq_token');
        window.location.href = '/login';
        return fail(401, 'Session expired. Please log in again.');
      }

      const contentType = xhr.getResponseHeader('content-type') || '';
      if (contentType.includes('application/x-ndjson')) {
        consumeNdjsonChunk(true);
        if (streamError) {
          return fail(streamError.statusCode || 422, streamError.message);
        }
        if (streamDonePayload && !settled) {
          settled = true;
          emit({ status: 'completed', stage: 'Done', percent: 100 });
          return resolve({ data: streamDonePayload });
        }
        return fail(xhr.status || 500, 'Incomplete upload response from server.');
      }

      // Non-streaming JSON fallback (for older deployed backend compatibility)
      let parsed = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        return fail(xhr.status || 500, 'Invalid response received from server.');
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const msg = parsed?.error?.message || parsed?.detail || `Upload failed (${xhr.status})`;
        return fail(xhr.status, msg, parsed);
      }
      settled = true;
      emit({ status: 'completed', stage: 'Done', percent: 100 });
      return resolve({ data: parsed });
    };

    xhr.onerror = () => fail(0, 'Network error while uploading PDF. Please try again.');
    xhr.ontimeout = () => fail(504, 'PDF processing timed out. Please try again with a valid text-based PDF.');
    xhr.onabort = () => fail(0, 'Upload cancelled.');

    xhr.send(formData);
  });
}
