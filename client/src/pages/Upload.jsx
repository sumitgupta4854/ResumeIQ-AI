import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Lock, Sparkles } from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import ResumeUploader from '../components/ResumeUploader.jsx';
import GuestAuthModal from '../components/GuestAuthModal.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';

const MAX_FILE_SIZE_MB = import.meta.env.PROD ? 4 : 5;

export default function Upload() {
  const { user } = useAuth();
  const { success, error } = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const [resumeId, setResumeId] = useState(null);
  const [usage, setUsage] = useState({ authenticated: Boolean(user), freeLimit: 5, used: 0, remaining: 5 });
  const [showAuthModal, setShowAuthModal] = useState(false);

  const fetchUsage = useCallback(async () => {
    try {
      const r = await api.get('/api/analysis/usage');
      if (r.data?.data) setUsage(r.data.data);
    } catch {
      // Ignore initial usage fetch error
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage, user]);

  const onFile = async (file) => {
    const ok = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!ok.includes(file.type) && !/\.pdf$|\.docx$/i.test(file.name)) return error('Only PDF and DOCX allowed.');
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) return error(`File too large (max ${MAX_FILE_SIZE_MB}MB).`);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('resume', file);
      const r = await api.post('/api/resumes/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview(r.data.data.preview);
      setResumeId(r.data.data.resume._id);
      success('Resume uploaded & text extracted!');
    } catch (e) { error(errMsg(e, 'Upload failed')); } finally { setBusy(false); }
  };

  const analyze = async () => {
    if (!usage.authenticated && usage.remaining === 0) {
      setShowAuthModal(true);
      return;
    }
    setBusy(true);
    try {
      const r = await api.post(`/api/analysis/${resumeId}`);
      if (r.data?.data?.usage) setUsage(r.data.data.usage);
      success(`Analysis complete: ${r.data.data.analysis.overallScore}/100`);
      nav(user ? `/app/report/${r.data.data.analysis._id}` : `/report/${r.data.data.analysis._id}`);
    } catch (e) {
      if (e?.response?.data?.error?.code === 'FREE_LIMIT_REACHED') {
        setUsage((prev) => ({ ...prev, used: prev.freeLimit, remaining: 0 }));
        setShowAuthModal(true);
      } else {
        error(errMsg(e, 'Analysis failed. Is the AI service running?'));
      }
    } finally { setBusy(false); }
  };

  return (
    <div className="grid">
      <div className="fc-header">
        <h2 style={{ margin: 0 }}>Upload resume</h2>
        <div className="fc-usage-card">
          {usage.authenticated ? (
            <span className="badge fc-usage-badge-pro">
              <Sparkles size={14} /> Signed In · Unlimited Analyses
            </span>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className={`badge ${usage.remaining === 0 ? 'fc-usage-badge-limit' : 'fc-usage-badge'}`}>
                {usage.remaining === 0 ? <Lock size={14} /> : <Sparkles size={14} />}
                {usage.remaining}/{usage.freeLimit} remaining
              </span>
              {usage.remaining === 0 && (
                <button type="button" className="btn btn-primary" onClick={() => setShowAuthModal(true)}>
                  Sign in to continue
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="card card-glow"><ResumeUploader onFile={onFile} busy={busy} progress={60} /></div>
      {preview && (
        <div className="card card-glow">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 10 }}><FileText size={20} /> Extracted text preview</h3>
          <pre className="muted" style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto', background: 'var(--bg-soft)', padding: 16, borderRadius: 14, border: '1px solid var(--border)' }}>{preview}</pre>
          <button className="btn btn-primary" onClick={analyze} disabled={busy || !resumeId}>{busy ? 'Analyzing…' : 'Run AI analysis'}</button>
        </div>
      )}

      {showAuthModal && (
        <GuestAuthModal
          subtitle="You have used all 5 free resume analyses. Sign up or log in to continue analyzing your resume with unlimited access."
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={fetchUsage}
        />
      )}
    </div>
  );
}
