import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Loader2, Lock, Sparkles } from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useUsage } from '../context/UsageContext.jsx';
import ResumeUploader from '../components/ResumeUploader.jsx';
import GuestAuthModal from '../components/GuestAuthModal.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';
import { ACTIVE_UPLOAD_STATUSES, uploadFormDataWithProgress } from '../utils/uploadWithProgress.js';

const MAX_FILE_SIZE_MB = import.meta.env.PROD ? 4 : 5;
const INITIAL_UPLOAD = { status: 'idle', percent: 0, etaText: '', filename: '', error: '' };

export default function Upload() {
  const { user } = useAuth();
  const { usage: globalUsage, refreshUsage, syncUsage } = useUsage();
  const usage = globalUsage.ats;
  const { success, error } = useToast();
  const nav = useNavigate();

  const [uploadState, setUploadState] = useState(INITIAL_UPLOAD);
  const [lastFile, setLastFile] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [preview, setPreview] = useState('');
  const [resumeId, setResumeId] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const analyzingRef = useRef(false);

  const isUploading = ACTIVE_UPLOAD_STATUSES.includes(uploadState.status);

  const onFile = async (file) => {
    const ok = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!ok.includes(file.type) && !/\.pdf$|\.docx$/i.test(file.name)) return error('Only PDF and DOCX allowed.');
    if (!file.size) return error('File is empty (0 bytes). Please choose a valid resume file.');
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) return error(`File too large (max ${MAX_FILE_SIZE_MB}MB).`);

    setLastFile(file);
    setPreview('');
    setResumeId(null);

    try {
      const fd = new FormData();
      fd.append('resume', file);
      const r = await uploadFormDataWithProgress({
        url: '/api/resumes/upload',
        formData: fd,
        filename: file.name,
        onStateChange: setUploadState
      });
      setPreview(r.data.data.preview);
      setResumeId(r.data.data.resume._id);
      success('Resume uploaded & validated!');
    } catch (e) {
      error(errMsg(e, 'Upload failed'));
    }
  };

  const analyze = async () => {
    if (analyzingRef.current || isUploading) return;
    if (!usage.authenticated && usage.remaining === 0) {
      setShowAuthModal(true);
      return;
    }
    analyzingRef.current = true;
    setAnalyzing(true);
    try {
      const r = await api.post(`/api/analysis/${resumeId}`);
      if (r.data?.data?.usage) syncUsage('ats', r.data.data.usage);
      success(`Analysis complete: ${r.data.data.analysis.overallScore}/100`);
      nav(user ? `/app/report/${r.data.data.analysis._id}` : `/report/${r.data.data.analysis._id}`);
    } catch (e) {
      if (e?.response?.data?.error?.code === 'FREE_LIMIT_REACHED') {
        syncUsage('ats', { used: usage.freeLimit, remaining: 0 });
        setShowAuthModal(true);
      } else {
        error(errMsg(e, 'Analysis failed. Is the AI service running?'));
      }
    } finally {
      analyzingRef.current = false;
      setAnalyzing(false);
    }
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

      <div className="card card-glow">
        <ResumeUploader
          onFile={onFile}
          busy={isUploading || analyzing}
          uploadState={uploadState}
          onRetry={lastFile ? () => onFile(lastFile) : undefined}
        />
      </div>

      {preview && (
        <div className="card card-glow">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileText size={20} /> Extracted text preview
          </h3>
          <pre className="muted" style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto', background: 'var(--bg-soft)', padding: 16, borderRadius: 14, border: '1px solid var(--border)' }}>{preview}</pre>
          <button className="btn btn-primary" onClick={analyze} disabled={analyzing || isUploading || !resumeId}>
            {analyzing && <Loader2 size={15} className="fc-spin" />}
            {analyzing ? 'Running AI ATS analysis…' : 'Run AI analysis'}
          </button>
        </div>
      )}

      {showAuthModal && (
        <GuestAuthModal
          subtitle="You have used all 5 free resume analyses. Sign up or log in to continue analyzing your resume with unlimited access."
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={refreshUsage}
        />
      )}
    </div>
  );
}
