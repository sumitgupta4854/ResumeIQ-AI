import { env } from '../config/env.js';

export async function aiFetch(path, { method = 'POST', body = null, timeoutMs = 60000 } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${env.pythonAiUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      let detailMsg = '';
      if (Array.isArray(data?.detail)) {
        detailMsg = data.detail.map((d) => d?.msg || (typeof d === 'string' ? d : JSON.stringify(d))).join('; ');
      } else if (data?.detail && typeof data.detail === 'object') {
        detailMsg = data.detail.message || JSON.stringify(data.detail);
      } else if (typeof data?.detail === 'string') {
        detailMsg = data.detail;
      }
      const err = new Error(detailMsg || data?.error?.message || `AI service error (${res.status})`);
      err.status = res.status < 500 ? res.status : 502;
      throw err;
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') {
      const err = new Error('AI service timed out. Please try again.');
      err.status = 504;
      throw err;
    }
    if (e.code === 'ECONNREFUSED' || /fetch failed/i.test(e.message || '')) {
      const err = new Error('AI service is unavailable. Start ai-service (uvicorn app.main:app) and set PYTHON_AI_URL.');
      err.status = 503;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export async function aiStream(path, { body = null, timeoutMs = 90000, onEvent } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${env.pythonAiUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
      signal: controller.signal
    });

    if (res.status === 404 && path === '/extract-text-stream') {
      const fallback = await aiFetch('/extract-text', { body, timeoutMs });
      if (onEvent) await onEvent({ stage: 'extracted', ...fallback });
      return fallback;
    }

    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data?.detail || data?.error?.message || `AI service error (${res.status})`);
      err.status = res.status < 500 ? res.status : 502;
      throw err;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalExtracted = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx;
      while ((nlIdx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nlIdx).trim();
        buffer = buffer.slice(nlIdx + 1);
        if (!line) continue;
        const evt = JSON.parse(line);
        if (evt.stage === 'error') {
          const err = new Error(evt.message || 'Extraction failed');
          err.status = evt.statusCode || 422;
          throw err;
        }
        if (evt.stage === 'extracted') {
          finalExtracted = evt;
        }
        if (onEvent) await onEvent(evt);
      }
    }

    if (buffer.trim()) {
      const evt = JSON.parse(buffer.trim());
      if (evt.stage === 'error') {
        const err = new Error(evt.message || 'Extraction failed');
        err.status = evt.statusCode || 422;
        throw err;
      }
      if (evt.stage === 'extracted') finalExtracted = evt;
      if (onEvent) await onEvent(evt);
    }

    if (!finalExtracted) {
      const err = new Error('Could not extract readable text from PDF.');
      err.status = 422;
      throw err;
    }
    return finalExtracted;
  } catch (e) {
    if (e.name === 'AbortError') {
      const err = new Error('AI service timed out. Please try again.');
      err.status = 504;
      throw err;
    }
    if (e.code === 'ECONNREFUSED' || /fetch failed/i.test(e.message || '')) {
      const err = new Error('AI service is unavailable. Start ai-service (uvicorn app.main:app) and set PYTHON_AI_URL.');
      err.status = 503;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
}
