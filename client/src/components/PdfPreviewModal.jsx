import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, X } from 'lucide-react';
import api from '../services/api.js';

export default function PdfPreviewModal({ resumeId, filename, onClose }) {
  const [blobUrl, setBlobUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    let createdUrl = '';
    setLoading(true);
    setErr('');

    api
      .get(`/api/candidates/resumes/${resumeId}/pdf`, { responseType: 'blob' })
      .then((res) => {
        if (!alive) return;
        const blob = new Blob([res.data], { type: 'application/pdf' });
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (alive) setErr('Could not load PDF preview.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [resumeId]);

  const handleDownload = () => {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename || 'candidate_resume.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`Preview ${filename}`} onClick={onClose}>
      <div className="card fc-pdf-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fc-pdf-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <FileText size={18} />
            <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {filename || 'Candidate Resume.pdf'}
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {blobUrl && (
              <>
                <a className="btn" href={blobUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={15} /> Open Tab
                </a>
                <button type="button" className="btn btn-primary" onClick={handleDownload}>
                  <Download size={15} /> Download PDF
                </button>
              </>
            )}
            <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="fc-pdf-frame-wrap">
          {loading && <div className="skeleton" style={{ height: '100%', borderRadius: 12 }} />}
          {!loading && err && <p className="muted" style={{ padding: 24 }}>{err}</p>}
          {!loading && !err && blobUrl && (
            <iframe className="fc-pdf-frame" src={blobUrl} title={filename || 'Resume PDF Preview'} />
          )}
        </div>
      </div>
    </div>
  );
}

