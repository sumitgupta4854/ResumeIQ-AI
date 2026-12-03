import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Filter,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  XCircle
} from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useUsage } from '../context/UsageContext.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';
import ScreenedCandidateCard from '../components/ScreenedCandidateCard.jsx';
import PdfPreviewModal from '../components/PdfPreviewModal.jsx';
import GuestAuthModal from '../components/GuestAuthModal.jsx';
import UploadProgressBar from '../components/UploadProgressBar.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { uploadFormDataWithProgress } from '../utils/uploadWithProgress.js';

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const EDUCATION_OPTIONS = ['', "Bachelor's", "Master's", 'PhD', 'Diploma', 'High School'];
const INITIAL_UPLOAD = { status: 'idle', percent: 0, etaText: '', filename: '', error: '', labelOverride: '' };

export default function CandidateSearch() {
  const { user } = useAuth();
  const { usage: globalUsage, refreshUsage, syncUsage } = useUsage();
  const usage = globalUsage.candidates;
  const { success, error } = useToast();
  const fileInputRef = useRef(null);
  const screeningRef = useRef(false);

  const [resumes, setResumes] = useState([]);
  const [loadingResumes, setLoadingResumes] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadState, setUploadState] = useState(INITIAL_UPLOAD);
  const [lastBatch, setLastBatch] = useState([]);
  const [dragActive, setDragActive] = useState(false);

  const [form, setForm] = useState({
    jobTitle: '',
    requiredSkills: '',
    requiredExperience: '',
    education: '',
    preferredLocation: '',
    additionalRequirements: '',
    candidatesRequired: 5
  });

  const [screening, setScreening] = useState(false);
  const [screenErr, setScreenErr] = useState('');
  const [result, setResult] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [sortBy, setSortBy] = useState('score');

  const [previewPdf, setPreviewPdf] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const fetchUsageAndResumes = useCallback(async () => {
    setLoadingResumes(true);
    try {
      const [rRes] = await Promise.all([
        api.get('/api/candidates/resumes'),
        refreshUsage()
      ]);
      if (rRes.data?.data?.resumes) setResumes(rRes.data.data.resumes);
    } catch {
      // Keep page usable even if initial fetch fails
    } finally {
      setLoadingResumes(false);
    }
  }, []);

  useEffect(() => {
    fetchUsageAndResumes();
  }, [fetchUsageAndResumes, user]);

  const handleFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const validPdfs = incoming.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    const rejected = incoming.filter(
      (f) => f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')
    );

    if (rejected.length) {
      error(`Skipped ${rejected.length} non-PDF file(s). Only PDF resumes are supported.`);
    }
    if (!validPdfs.length) return;

    setLastBatch(validPdfs);
    setUploading(true);
    const chunkSize = import.meta.env.PROD ? 1 : 10;
    const totalBatchBytes = validPdfs.reduce((sum, f) => sum + (f.size || 0), 0);
    const batchStartTime = Date.now();
    let completedBatchBytes = 0;
    let totalUploaded = 0;
    const failedItems = [];

    try {
      for (let i = 0; i < validPdfs.length; i += chunkSize) {
        const chunk = validPdfs.slice(i, i + chunkSize);
        const chunkBytes = chunk.reduce((sum, f) => sum + (f.size || 0), 0);
        const batchLabel = validPdfs.length > 1
          ? `Uploading (${Math.min(i + chunk.length, validPdfs.length)}/${validPdfs.length})`
          : '';
        const chunkLabel = chunk.length === 1 ? chunk[0].name : `${chunk.length} PDF files`;

        const fd = new FormData();
        chunk.forEach((f) => fd.append('resumes', f));

        try {
          const res = await uploadFormDataWithProgress({
            url: '/api/candidates/upload',
            formData: fd,
            filename: chunkLabel,
            onStateChange: (st) => {
              if (validPdfs.length === 1) {
                setUploadState({ ...st, labelOverride: '' });
                return;
              }
              const chunkLoaded = st.status === 'uploading'
                ? Math.round((st.percent / 100) * chunkBytes)
                : chunkBytes;
              const overallLoaded = completedBatchBytes + chunkLoaded;
              const overallPct = totalBatchBytes > 0
                ? Math.min(100, Math.round((overallLoaded * 100) / totalBatchBytes))
                : st.percent;
              const elapsedSec = (Date.now() - batchStartTime) / 1000;
              let etaText = '';
              if (st.status === 'uploading' && elapsedSec >= 0.3 && overallLoaded > 0 && overallLoaded < totalBatchBytes) {
                const remSec = Math.ceil((totalBatchBytes - overallLoaded) / (overallLoaded / elapsedSec));
                etaText = remSec < 60 ? `~${remSec}s left` : `~${Math.floor(remSec / 60)}m ${remSec % 60}s left`;
              }
              setUploadState({
                ...st,
                percent: overallPct,
                etaText,
                labelOverride: st.status === 'uploading' ? batchLabel : ''
              });
            }
          });
          const uploaded = res.data?.data?.uploaded || [];
          const failed = res.data?.data?.failed || [];
          totalUploaded += uploaded.length;
          if (uploaded.length) {
            setResumes((prev) => [...uploaded, ...prev]);
          }
          failed.forEach((item) => {
            const matchFile = chunk.find((f) => f.name === item.filename) || null;
            failedItems.push({
              id: `err-${Date.now()}-${item.filename}`,
              filename: item.filename,
              sizeBytes: matchFile?.size || 0,
              status: 'error',
              errorMessage: item.error,
              rawFile: matchFile
            });
          });
        } catch (err) {
          const msg = errMsg(err, 'Failed to upload batch');
          chunk.forEach((f) => {
            failedItems.push({
              id: `err-${Date.now()}-${f.name}`,
              filename: f.name,
              sizeBytes: f.size,
              status: 'error',
              errorMessage: msg,
              rawFile: f
            });
          });
        } finally {
          completedBatchBytes += chunkBytes;
        }
      }

      if (failedItems.length) {
        setResumes((prev) => [...failedItems, ...prev]);
      }
      if (totalUploaded > 0) {
        setUploadState({ status: 'completed', percent: 100, etaText: '', filename: `${totalUploaded} PDF${totalUploaded > 1 ? 's' : ''} ready`, error: '', labelOverride: '' });
        success(`Uploaded ${totalUploaded} PDF resume${totalUploaded > 1 ? 's' : ''}.`);
      } else if (failedItems.length) {
        setUploadState({ status: 'error', percent: 0, etaText: '', filename: failedItems[0].filename, error: failedItems[0].errorMessage, labelOverride: '' });
        error(failedItems[0].errorMessage || 'Could not process uploaded PDFs.');
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const retryFailedItem = (item) => {
    if (!item?.rawFile || uploading) return;
    setResumes((prev) => prev.filter((r) => r.id !== item.id));
    handleFiles([item.rawFile]);
  };

  const removeResume = async (item) => {
    if (item.status === 'error') {
      setResumes((prev) => prev.filter((r) => r.id !== item.id));
      if (!uploading) setUploadState(INITIAL_UPLOAD);
      return;
    }
    try {
      await api.delete(`/api/candidates/resumes/${item.id}`);
      setResumes((prev) => prev.filter((r) => r.id !== item.id));
      if (!uploading) setUploadState(INITIAL_UPLOAD);
      success(`Removed ${item.filename}`);
    } catch (err) {
      error(errMsg(err, 'Could not remove resume'));
    }
  };

  const downloadPdf = async (resumeId, filename) => {
    setDownloadingId(resumeId);
    try {
      const res = await api.get(`/api/candidates/resumes/${resumeId}/pdf?download=1`, {
        responseType: 'blob'
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'candidate_resume.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      error(errMsg(err, 'Could not download PDF'));
    } finally {
      setDownloadingId(null);
    }
  };

  const readyResumes = useMemo(() => resumes.filter((r) => r.status === 'ready'), [resumes]);

  const fillExample = () => {
    setForm({
      jobTitle: 'Python Developer',
      requiredSkills: 'Python, Django, SQL',
      requiredExperience: '2-5 years',
      education: "Bachelor's",
      preferredLocation: 'Bangalore',
      additionalRequirements: 'REST APIs, PostgreSQL, Docker',
      candidatesRequired: 5
    });
  };

  const runScreening = async (e) => {
    e?.preventDefault();
    if (screeningRef.current) return;
    if (!readyResumes.length) {
      error('Please upload at least one valid PDF resume first.');
      return;
    }
    if (form.jobTitle.trim().length < 2) {
      error('Please enter a Job Title.');
      return;
    }
    if (!usage.authenticated && usage.remaining === 0) {
      setShowAuthModal(true);
      return;
    }

    screeningRef.current = true;
    setScreening(true);
    setScreenErr('');
    try {
      const res = await api.post('/api/candidates/screen', {
        jobTitle: form.jobTitle.trim(),
        requiredSkills: form.requiredSkills,
        requiredExperience: form.requiredExperience.trim(),
        education: form.education,
        preferredLocation: form.preferredLocation.trim(),
        additionalRequirements: form.additionalRequirements.trim(),
        candidatesRequired: Number(form.candidatesRequired) || 5,
        resumeIds: readyResumes.map((r) => r.id)
      });
      const data = res.data.data;
      setResult(data);
      if (data.usage) syncUsage('candidates', data.usage);
      success(`Screened ${data.totalAnalyzed} resumes and shortlisted top ${data.returnedCount}.`);
    } catch (err) {
      if (err?.response?.data?.error?.code === 'FREE_LIMIT_REACHED') {
        syncUsage('candidates', { used: usage.freeLimit, remaining: 0 });
        setShowAuthModal(true);
      } else {
        setScreenErr(errMsg(err, 'Candidate screening failed. Is the AI service running?'));
      }
    } finally {
      screeningRef.current = false;
      setScreening(false);
    }
  };

  const visibleCandidates = useMemo(() => {
    const list = result?.candidates || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter((c) => {
      if (c.match_score < minScore) return false;
      if (!q) return true;
      const hay = [
        c.name,
        c.filename,
        c.job_title || '',
        c.location || '',
        ...(c.skills || [])
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'experience') return (b.experience_years ?? -1) - (a.experience_years ?? -1);
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
      return b.match_score - a.match_score;
    });
  }, [result, searchQuery, minScore, sortBy]);

  const avgScore = useMemo(() => {
    const list = result?.candidates || [];
    if (!list.length) return 0;
    return Math.round(list.reduce((sum, c) => sum + c.match_score, 0) / list.length);
  }, [result]);

  return (
    <div className="grid fc-page">
      <div className="fc-header">
        <div>
          <span className="eyebrow"><Users size={14} /> AI Recruiter Screening</span>
          <h2 style={{ margin: '4px 0 6px' }}>Find Top Candidates</h2>
          <p className="muted" style={{ margin: 0 }}>
            Upload multiple candidate PDFs, specify your hiring criteria, and let AI rank and shortlist the strongest matches.
          </p>
        </div>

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

      <div className="fc-workspace-grid">
        {/* 1. Multiple PDF Resume Upload */}
        <section className="card card-glow">
          <div className="fc-step-head">
            <span className="fc-step-num">1</span>
            <div>
              <h3 style={{ margin: 0 }}>Upload Candidate Resumes (PDF)</h3>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: 13.5 }}>
                Drag & drop multiple PDFs at once. Click any uploaded file to preview its original PDF.
              </p>
            </div>
          </div>

          <div
            className={`fc-dropzone ${dragActive ? 'active' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => !uploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploading) fileInputRef.current?.click();
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => handleFiles(e.target.files)}
            />
            <UploadCloud size={32} />
            <strong>Drop PDF resumes here or click to browse</strong>
            <span className="muted" style={{ fontSize: 13 }}>Supports batch upload (up to 50 PDFs, max 10 MB each)</span>
            {uploadState.status !== 'idle' && (
              <UploadProgressBar
                status={uploadState.status}
                percent={uploadState.percent}
              />
            )}
          </div>

          <div className="fc-upload-list-head">
            <strong>Uploaded Resumes ({readyResumes.length} ready)</strong>
          </div>

          {loadingResumes ? (
            <LoadingSkeleton lines={3} />
          ) : !resumes.length ? (
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>
              No candidate resumes uploaded yet.
            </p>
          ) : (
            <div className="fc-resume-list">
              {resumes.map((r) => (
                <div key={r.id} className={`fc-resume-item ${r.status === 'error' ? 'is-error' : ''}`}>
                  <button
                    type="button"
                    className="fc-resume-link"
                    disabled={r.status !== 'ready'}
                    onClick={() => r.status === 'ready' && setPreviewPdf({ id: r.id, filename: r.filename })}
                    title={r.status === 'ready' ? 'Click to preview PDF' : r.errorMessage}
                  >
                    <FileText size={16} style={{ flex: '0 0 auto' }} />
                    <span className="fc-resume-name">
                      {r.filename}
                      {r.status === 'error' && r.errorMessage && (
                        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--red)', fontWeight: 500, whiteSpace: 'normal' }}>
                          {r.errorMessage}
                        </span>
                      )}
                    </span>
                  </button>

                  <span className="muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
                    {formatBytes(r.sizeBytes)}
                  </span>

                  {r.status === 'ready' ? (
                    <span className="badge fc-status-ok"><CheckCircle2 size={12} /> Ready</span>
                  ) : (
                    <span className="badge fc-status-err" title={r.errorMessage}><XCircle size={12} /> Failed</span>
                  )}

                  <div className="fc-resume-actions">
                    {r.status === 'error' && r.rawFile && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '6px 8px', color: 'var(--indigo)' }}
                        title="Retry upload"
                        disabled={uploading}
                        onClick={() => retryFailedItem(r)}
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                    {r.status === 'ready' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '6px 8px' }}
                          title="Preview PDF"
                          onClick={() => setPreviewPdf({ id: r.id, filename: r.filename })}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '6px 8px' }}
                          title="Download PDF"
                          disabled={downloadingId === r.id}
                          onClick={() => downloadPdf(r.id, r.filename)}
                        >
                          <Download size={15} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '6px 8px', color: 'var(--red)' }}
                      title="Remove resume"
                      onClick={() => removeResume(r)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Recruiter Requirements Form */}
        <section className="card card-glow">
          <div className="fc-step-head" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span className="fc-step-num">2</span>
              <div>
                <h3 style={{ margin: 0 }}>Hiring Requirements</h3>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 13.5 }}>
                  Tell the AI what kind of candidates you want to shortlist.
                </p>
              </div>
            </div>
            <button type="button" className="badge" style={{ cursor: 'pointer' }} onClick={fillExample}>
              Fill sample
            </button>
          </div>

          <form onSubmit={runScreening} className="grid" style={{ gap: 14 }}>
            <div className="fc-form-row">
              <label>
                Job Title *
                <input
                  className="input"
                  placeholder="e.g. Python Developer"
                  required
                  value={form.jobTitle}
                  onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                />
              </label>
              <label>
                Candidates Required *
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={form.candidatesRequired}
                  onChange={(e) => setForm({ ...form, candidatesRequired: e.target.value })}
                />
              </label>
            </div>

            <label>
              Required Skills (comma-separated)
              <input
                className="input"
                placeholder="e.g. Python, Django, SQL, Docker"
                value={form.requiredSkills}
                onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })}
              />
            </label>

            <div className="fc-form-row">
              <label>
                Required Experience
                <input
                  className="input"
                  placeholder="e.g. 2-5 years"
                  value={form.requiredExperience}
                  onChange={(e) => setForm({ ...form, requiredExperience: e.target.value })}
                />
              </label>
              <label>
                Education
                <select
                  className="input"
                  value={form.education}
                  onChange={(e) => setForm({ ...form, education: e.target.value })}
                >
                  {EDUCATION_OPTIONS.map((opt) => (
                    <option key={opt || 'any'} value={opt}>
                      {opt || 'Any education level'}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Preferred Location
              <input
                className="input"
                placeholder="e.g. Bangalore, Remote"
                value={form.preferredLocation}
                onChange={(e) => setForm({ ...form, preferredLocation: e.target.value })}
              />
            </label>

            <label>
              Additional Requirements
              <textarea
                className="textarea"
                style={{ minHeight: 82 }}
                placeholder="Any specific domain experience, certifications, or responsibilities…"
                value={form.additionalRequirements}
                onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })}
              />
            </label>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={screening || uploading || !readyResumes.length}
              style={{ justifySelf: 'start' }}
            >
              {screening ? <Loader2 size={16} className="fc-spin" /> : <Sparkles size={16} />}
              {screening
                ? `Screening ${readyResumes.length} resume(s)…`
                : `Screen ${readyResumes.length} Resume${readyResumes.length === 1 ? '' : 's'} & Shortlist Top ${form.candidatesRequired || 5}`}
            </button>
          </form>
        </section>
      </div>

      {/* Progress / Error */}
      {screening && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Search size={18} />
            <strong>Analyzing {readyResumes.length} candidate resume(s) against your criteria…</strong>
          </div>
          <LoadingSkeleton lines={4} />
        </div>
      )}

      {screenErr && !screening && <ErrorMessage message={screenErr} onRetry={runScreening} />}

      {/* 3. Top Candidate Results Dashboard */}
      {result && !screening && (
        <section className="grid" style={{ gap: 18 }}>
          <div className="fc-stats-row">
            <div className="card fc-stat-box">
              <span className="muted">Resumes Analyzed</span>
              <strong>{result.totalAnalyzed}</strong>
            </div>
            <div className="card fc-stat-box">
              <span className="muted">Top Candidates Shortlisted</span>
              <strong>{result.returnedCount}</strong>
            </div>
            <div className="card fc-stat-box">
              <span className="muted">Highest Match</span>
              <strong>{result.candidates?.[0]?.match_score ?? 0}%</strong>
            </div>
            <div className="card fc-stat-box">
              <span className="muted">Average Top Match</span>
              <strong>{avgScore}%</strong>
            </div>
          </div>

          <div className="card">
            <div className="filter-bar">
              <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Filter size={16} /> Showing {visibleCandidates.length} of {result.candidates.length} shortlisted
              </strong>

              <input
                className="input"
                style={{ maxWidth: 240, padding: '8px 12px' }}
                placeholder="Filter by name or skill…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                Min match
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                />
                <span className="badge">{minScore}%</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                Sort
                <select
                  className="input"
                  style={{ width: 'auto', padding: '7px 10px' }}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="score">Match Score</option>
                  <option value="experience">Experience</option>
                  <option value="name">Name (A–Z)</option>
                </select>
              </label>
            </div>
          </div>

          {!visibleCandidates.length ? (
            <div className="card" style={{ textAlign: 'center', padding: 36 }}>
              <p className="muted" style={{ margin: 0 }}>
                No candidates match your current filter. Try lowering the minimum match score.
              </p>
            </div>
          ) : (
            <div className="grid grid-2">
              {visibleCandidates.map((c) => (
                <ScreenedCandidateCard
                  key={c.id}
                  candidate={c}
                  requiredExperience={form.requiredExperience}
                  onPreviewPdf={(cand) => setPreviewPdf({ id: cand.id, filename: cand.filename })}
                  onDownloadPdf={(cand) => downloadPdf(cand.id, cand.filename)}
                  downloading={downloadingId === c.id}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {previewPdf && (
        <PdfPreviewModal
          resumeId={previewPdf.id}
          filename={previewPdf.filename}
          onClose={() => setPreviewPdf(null)}
        />
      )}

      {showAuthModal && (
        <GuestAuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={fetchUsageAndResumes}
        />
      )}
    </div>
  );
}
