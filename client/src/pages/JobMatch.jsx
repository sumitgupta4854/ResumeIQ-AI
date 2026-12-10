import { useEffect, useRef, useState } from 'react';
import { Briefcase, Check, GraduationCap, Loader2, ShieldCheck, Upload, X } from 'lucide-react';
import api from '../services/api.js';
import SkillBadge from '../components/SkillBadge.jsx';
import UploadProgressBar from '../components/UploadProgressBar.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';
import { ACTIVE_UPLOAD_STATUSES, uploadFormDataWithProgress } from '../utils/uploadWithProgress.js';

const MAX_FILE_SIZE_MB = import.meta.env.PROD ? 4 : 5;
const INITIAL_UPLOAD = { status: 'idle', percent: 0, etaText: '', filename: '', error: '' };

function verdictStyle(verdict = '') {
  if (verdict === 'Highly Eligible') return { background: 'var(--grad-lime)', color: '#fff' };
  if (verdict === 'Eligible') return { background: 'var(--grad-primary)', color: '#fff' };
  if (verdict === 'Partially Eligible') return { background: 'var(--grad-warm)', color: '#fff' };
  return { background: 'linear-gradient(135deg,#ef4444,#b91c1c)', color: '#fff' };
}

export default function JobMatch() {
  const { success, error } = useToast();
  const fileRef = useRef(null);
  const [resumes, setResumes] = useState([]);
  const [form, setForm] = useState({ resumeId: '', jobTitle: '', jobDescription: '' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploadState, setUploadState] = useState(INITIAL_UPLOAD);
  const [lastFile, setLastFile] = useState(null);

  const isUploading = ACTIVE_UPLOAD_STATUSES.includes(uploadState.status);

  useEffect(() => {
    api.get('/api/resumes').then((r) => {
      const list = r.data?.data?.resumes || [];
      setResumes(list);
      if (list[0]) setForm((f) => ({ ...f, resumeId: list[0]._id }));
    }).catch(() => {});
  }, []);

  const uploadPdf = async (file) => {
    if (!file) return;
    const ok = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!ok.includes(file.type) && !/\.pdf$|\.docx$/i.test(file.name)) {
      return error('Only PDF and DOCX files are allowed.');
    }
    if (!file.size) {
      return error('File is empty (0 bytes). Please choose a valid resume file.');
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      return error(`File too large (max ${MAX_FILE_SIZE_MB}MB).`);
    }
    setLastFile(file);
    try {
      const fd = new FormData();
      fd.append('resume', file);
      const r = await uploadFormDataWithProgress({
        url: '/api/resumes/upload',
        formData: fd,
        filename: file.name,
        onStateChange: setUploadState
      });
      const created = r.data?.data?.resume;
      if (created) {
        setResumes((prev) => [created, ...prev]);
        setForm((f) => ({ ...f, resumeId: created._id }));
      }
      success('Resume validated & uploaded!');
    } catch (e) {
      error(errMsg(e, 'Resume validation failed'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.resumeId) return error('Please select or upload a valid resume first.');
    setBusy(true);
    setResult(null);
    try {
      const r = await api.post('/api/jobs/match', form);
      setResult(r.data.data);
      success(`Match: ${r.data.data.match.matchScore}%`);
    } catch (e) {
      error(errMsg(e, 'Match failed'));
    } finally {
      setBusy(false);
    }
  };

  const m = result?.match;
  const raw = result?.raw;
  const eligibility = m?.eligibilityScore ?? raw?.eligibility_score ?? m?.matchScore;
  const verdict = m?.verdict || raw?.verdict || '';
  const explanation = m?.scoreExplanation || raw?.score_explanation || '';
  const expMatch = m?.experienceMatch || raw?.experience_match;
  const eduMatch = m?.educationMatch || raw?.education_match;
  const mandSat = m?.mandatorySatisfied || raw?.mandatory_satisfied || [];
  const mandMiss = m?.mandatoryMissing || raw?.mandatory_missing || [];

  return (
    <div className="grid">
      <h2 style={{ margin: 0 }}>Job description matching</h2>
      <div className="card card-glow">
        <p className="muted" style={{ marginTop: 0 }}>
          Compares your resume strictly against the pasted job description — evaluating skills, experience, education, and mandatory vs preferred criteria.
        </p>
        <form onSubmit={submit} className="grid">
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 260px' }}>
              Resume
              <select
                className="select"
                value={form.resumeId}
                onChange={(e) => setForm({ ...form, resumeId: e.target.value })}
                required
              >
                {!resumes.length && <option value="">No resumes uploaded yet</option>}
                {resumes.map((r) => <option key={r._id} value={r._id}>{r.title}</option>)}
              </select>
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              style={{ display: 'none' }}
              onChange={(e) => uploadPdf(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn"
              disabled={isUploading}
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={15} /> {isUploading ? 'Uploading…' : 'Upload Resume PDF'}
            </button>
            {uploadState.status !== 'idle' && (
              <UploadProgressBar
                status={uploadState.status}
                stage={uploadState.stage}
                percent={uploadState.percent}
              />
            )}
          </div>

          <label>
            Job title (optional)
            <input
              className="input"
              placeholder="e.g. Frontend Engineer"
              value={form.jobTitle}
              onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            />
          </label>
          <label>
            Job description
            <textarea
              className="textarea"
              placeholder="Paste job description (min 10 chars)…"
              required
              minLength={10}
              value={form.jobDescription}
              onChange={(e) => setForm({ ...form, jobDescription: e.target.value })}
            />
          </label>
          <button className="btn btn-primary" disabled={busy || isUploading} style={{ justifySelf: 'start' }}>
            {busy && <Loader2 size={15} className="fc-spin" />}
            {busy ? 'Analyzing job match…' : 'Compare'}
          </button>
        </form>
      </div>

      {m && (
        <div className="card card-glow grid" style={{ gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
              <Briefcase size={20} /> Overall Match: <span className="gradient-text">{m.matchScore}%</span>
              <span className="muted" style={{ fontSize: 15, fontWeight: 600 }}>· Eligibility: {eligibility}%</span>
            </h3>
            {verdict && <span className="match-pill" style={verdictStyle(verdict)}>{verdict}</span>}
          </div>

          {explanation && (
            <div className="fc-reason-box">
              <ShieldCheck size={16} style={{ flex: '0 0 auto', marginTop: 2 }} />
              <span>{explanation}</span>
            </div>
          )}

          {raw?.breakdown && (
            <div className="score-bars">
              {Object.entries(raw.breakdown)
                .filter(([, val]) => val != null)
                .map(([key, val]) => (
                  <div className="row" key={key}>
                    <span className="muted" style={{ textTransform: 'capitalize' }}>{key.replace(/_/g, ' ')}</span>
                    <span className="mini-progress"><div style={{ width: `${val}%` }} /></span>
                    <span style={{ textAlign: 'right', fontWeight: 700 }}>{val}%</span>
                  </div>
                ))}
            </div>
          )}

          {(expMatch || eduMatch) && (
            <div className="grid grid-2">
              {expMatch && (
                <div className="card" style={{ background: 'var(--card-soft)' }}>
                  <p style={{ fontWeight: 700, marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Briefcase size={16} /> Experience Match
                  </p>
                  <p className="muted" style={{ margin: '4px 0' }}><strong>JD Required:</strong> {expMatch.required}</p>
                  <p className="muted" style={{ margin: '4px 0' }}><strong>Your Resume:</strong> {expMatch.candidate}</p>
                </div>
              )}
              {eduMatch && (
                <div className="card" style={{ background: 'var(--card-soft)' }}>
                  <p style={{ fontWeight: 700, marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <GraduationCap size={16} /> Education Match
                  </p>
                  <p className="muted" style={{ margin: '4px 0' }}><strong>JD Required:</strong> {eduMatch.required}</p>
                  <p className="muted" style={{ margin: '4px 0' }}><strong>Your Resume:</strong> {eduMatch.candidate}</p>
                </div>
              )}
            </div>
          )}

          {(mandSat.length > 0 || mandMiss.length > 0) && (
            <div className="grid grid-2">
              <div className="card" style={{ borderLeft: '4px solid var(--green)', background: 'var(--card-soft)' }}>
                <p style={{ fontWeight: 700, marginTop: 0, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--green)' }}>
                  <Check size={18} /> Mandatory Requirements Satisfied ({mandSat.length})
                </p>
                <div>{mandSat.length ? mandSat.map((s) => <SkillBadge key={s} skill={s} />) : <span className="muted">None</span>}</div>
              </div>
              <div className="card" style={{ borderLeft: '4px solid var(--red)', background: 'var(--card-soft)' }}>
                <p style={{ fontWeight: 700, marginTop: 0, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--red)' }}>
                  <X size={18} /> Mandatory Requirements Missing ({mandMiss.length})
                </p>
                <div>{mandMiss.length ? mandMiss.map((s) => <SkillBadge key={s} skill={s} />) : <span className="muted">None</span>}</div>
              </div>
            </div>
          )}

          <div className="grid grid-2 jm-skills-grid">
            {(() => {
              const matchedList = m.matchedSkills || [];
              const missingList = m.missingSkills || [];
              const hasMatched = matchedList.length > 0;
              const hasMissing = missingList.length > 0;
              return (
                <>
                  <div className={`card jm-skill-card ${hasMatched ? 'jm-skill-card-matched' : 'jm-skill-card-neutral'}`}>
                    <p className="jm-skill-head">
                      <Check size={18} /> Matched Skills
                    </p>
                    <div className="jm-skill-list">
                      {hasMatched ? (
                        matchedList.map((s) => <SkillBadge key={s} skill={s} />)
                      ) : (
                        <span className="jm-skill-empty">No matching skills found</span>
                      )}
                    </div>
                  </div>
                  <div className={`card jm-skill-card ${hasMissing ? 'jm-skill-card-missing' : 'jm-skill-card-neutral'}`}>
                    <p className="jm-skill-head">
                      <X size={18} /> Missing Skills (prioritized)
                    </p>
                    <div className="jm-skill-list">
                      {hasMissing ? (
                        missingList.map((s) => <SkillBadge key={s} skill={s} />)
                      ) : (
                        <span className="jm-skill-empty">
                          {raw?.has_jd_skills === false || (!hasMatched && !hasMissing)
                            ? 'No required skills detected in Job Description'
                            : 'All detected JD skills matched'}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          <p style={{ margin: 0 }}><strong>Missing keywords:</strong> <span className="muted">{m.missingKeywords.join(', ') || '—'}</span></p>
          <div>
            <h4 style={{ marginTop: 0 }}>Suggested improvements</h4>
            <ol style={{ paddingLeft: 18, lineHeight: 1.9, marginBottom: 0 }}>
              {m.recommendations.map((r, i) => <li key={i}>{r}</li>)}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
