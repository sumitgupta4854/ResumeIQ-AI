import api from '../services/api.js';
import { errMsg } from '../context/ToastContext.jsx';

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `~${Math.ceil(seconds)}s left`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return `~${m}m ${s}s left`;
}

/**
 * Uploads FormData via Axios with real byte-level progress (0-100%),
 * speed-based ETA, and explicit Uploading -> Processing -> Validating -> Completed/Error states.
 */
export async function uploadFormDataWithProgress({
  url,
  formData,
  filename,
  onStateChange
}) {
  const startTime = Date.now();

  onStateChange({
    status: 'uploading',
    percent: 0,
    etaText: '',
    filename,
    error: ''
  });

  try {
    const response = await api.post(url, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        const total = evt.total || 0;
        const loaded = evt.loaded || 0;
        if (!total) return;

        const percent = Math.min(100, Math.round((loaded * 100) / total));
        const elapsedSec = (Date.now() - startTime) / 1000;

        if (percent < 100) {
          let etaText = '';
          if (elapsedSec >= 0.3 && loaded > 0) {
            const speed = loaded / elapsedSec;
            if (speed > 0) {
              etaText = formatEta((total - loaded) / speed);
            }
          }
          onStateChange({
            status: 'uploading',
            percent,
            etaText,
            filename,
            error: ''
          });
        } else {
          onStateChange({
            status: 'processing',
            percent: 100,
            etaText: '',
            filename,
            error: ''
          });
        }
      }
    });

    onStateChange({
      status: 'completed',
      percent: 100,
      etaText: '',
      filename,
      error: ''
    });
    return response;
  } catch (err) {
    const message = errMsg(err, 'Upload failed');
    onStateChange({
      status: 'error',
      percent: 0,
      etaText: '',
      filename,
      error: message
    });
    throw err;
  }
}
