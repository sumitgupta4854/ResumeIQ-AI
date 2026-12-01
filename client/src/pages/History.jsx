import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Check,
  Eye,
  FileText,
  History as HistoryIcon,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X
} from 'lucide-react';
import api from '../services/api.js';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal.jsx';
import SkillBadge from '../components/SkillBadge.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';

export default function History() {
  const { success, error } = useToast();
  const nav = useNavigate();

  const [items, setItems] = useState([]);
  const [matches, setMatches] = useState([]);
  const [screenings, setScreenings] = useState([]);
  const [tab, setTab] = useState('resumes');
  const [del, setDel] = useState(null); // { type: 'analysis' | 'match' | 'screening', id, label }
  const [busy, setBusy] = useState(false);

  const [selectedMatch, setSelectedMatch] = useState(null);
  const [selectedScreening, setSelectedScreening] = useState(null);

  const load = async () => {
    try {
      const [r1, r2, r3] = await Promise.all([
        api.get('/api/analysis/history'),
        api.get('/api/jobs/matches'),
        api.get('/api/candidates/history')
      ]);
      setItems(r1.data?.data?.history || []);
      setMatches(r2.data?.data?.matches || []);
      setScreenings(r3.data?.data?.screenings || []);
    } catch (e) {
      error(errMsg(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const doDelete = async () => {
    if (!del) return;
    setBusy(true);
    try {
      if (del.type === 'analysis') {
        await api.delete(`/api/analysis/${del.id}`);
        success('Analysis deleted from history');
      } else if (del.type === 'match') {
        await api.delete(`/api/jobs/matches/${del.id}`);
        success('Job match deleted from history');
      } else if (del.type === 'screening') {
        await api.delete(`/api/candidates/history/${del.id}`);
        success('Candidate screening deleted from history');
      }
      setDel(null);
      load();
    } catch (e) {
      error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid">
      <div className="fc-header">
        <div>
          <h2 style={{ margin: 0 }}>Complete Activity History</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Click any saved item to view its full report, scores, and AI feedback without rerunning.
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn ${tab === 'resumes' ? 'btn-primary' : ''}`}
          onClick={() => setTab('resumes')}
        >
          <FileText size={15} /> Resume &amp; ATS ({items.length})
        </button>
        <button
          type="button"
          className={`btn ${tab === 'matches' ? 'btn-primary' : ''}`}
          onClick={() => setTab('matches')}
        >
          <Briefcase size={15} /> Job Match ({matches.length})
        </button>
        <button
          type="button"
          className={`btn ${tab === 'candidates' ? 'btn-primary' : ''}`}
          onClick={() => setTab('candidates')}
        >
          <Users size={15} /> Find Candidates ({screenings.length})
        </button>
      </div>

      {tab === 'resumes' && (
        !items.length ? (
          <div className="card card-glow" style={{ textAlign: 'center', padding: 48 }}>
            <div className="dropzone-icon" style={{ background: 'var(--grad-cool)' }}><HistoryIcon size={28} /></div>
            <p className="muted">No resume or ATS analyses yet. Upload a resume to begin.</p>
            <Link className="btn btn-primary" to="/app/upload"><Upload size={16} /> Upload Resume</Link>
          </div>
        ) : (
          <div className="card card-glow">
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>File Name</th><th>ATS Score</th><th>Skills</th><th>Method</th><th></th></tr>
                </thead>
                <tbody>
                  {items.map((a) => (
                    <tr
                      key={a._id}
                      className="clickable-row"
                      onClick={() => nav(`/app/report/${a._id}`)}
                    >
                      <td className="muted">{new Date(a.createdAt).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{a.resumeId?.originalFilename || a.resumeId?.title || 'Resume'}</td>
                      <td><span className="badge">{a.overallScore}/100</span></td>
                      <td className="muted">{(a.skills || []).length}</td>
                      <td className="muted">{a.analysisMethod}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <Link className="btn" to={`/app/report/${a._id}`} style={{ marginRight: 6 }}>
                          <Eye size={14} /> View
                        </Link>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => setDel({ type: 'analysis', id: a._id, label: a.resumeId?.title || 'this analysis' })}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === 'matches' && (
        !matches.length ? (
          <div className="card card-glow" style={{ textAlign: 'center', padding: 48 }}>
            <div className="dropzone-icon" style={{ background: 'var(--grad-sunset)' }}><HistoryIcon size={28} /></div>
            <p className="muted">No job matches yet. Try Job Match to align a resume with a job description.</p>
            <Link className="btn btn-primary" to="/app/jobs"><Briefcase size={16} /> Job Match</Link>
          </div>
        ) : (
          <div className="card card-glow">
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>Role</th><th>Resume</th><th>Match</th><th>Verdict</th><th></th></tr>
                </thead>
                <tbody>
                  {matches.map((m) => (
                    <tr
                      key={m._id}
                      className="clickable-row"
                      onClick={() => setSelectedMatch(m)}
                    >
                      <td className="muted">{new Date(m.createdAt).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{m.jobTitle || 'Untitled role'}</td>
                      <td className="muted">{m.resumeId?.originalFilename || m.resumeId?.title || '—'}</td>
                      <td><span className="badge">{m.matchScore}%</span></td>
                      <td className="muted">{m.verdict || '—'}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="btn" style={{ marginRight: 6 }} onClick={() => setSelectedMatch(m)}>
                          <Eye size={14} /> View
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => setDel({ type: 'match', id: m._id, label: m.jobTitle || 'this job match' })}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === 'candidates' && (
        !screenings.length ? (
          <div className="card card-glow" style={{ textAlign: 'center', padding: 48 }}>
            <div className="dropzone-icon" style={{ background: 'var(--grad-lime)' }}><Users size={28} /></div>
            <p className="muted">No candidate screening runs saved yet. Screen candidate PDFs in Find Candidates.</p>
            <Link className="btn btn-primary" to="/app/candidates"><Users size={16} /> Find Candidates</Link>
          </div>
        ) : (
          <div className="card card-glow">
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>Job Title</th><th>Resumes Screened</th><th>Shortlisted</th><th>Top Score</th><th></th></tr>
                </thead>
                <tbody>
                  {screenings.map((s) => (
                    <tr
                      key={s._id}
                      className="clickable-row"
                      onClick={() => setSelectedScreening(s)}
                    >
                      <td className="muted">{new Date(s.createdAt).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{s.jobTitle}</td>
                      <td className="muted">{s.totalAnalyzed}</td>
                      <td className="muted">{s.returnedCount}</td>
                      <td><span className="badge">{s.candidates?.[0]?.match_score ?? 0}%</span></td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="btn" style={{ marginRight: 6 }} onClick={() => setSelectedScreening(s)}>
                          <Eye size={14} /> View
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => setDel({ type: 'screening', id: s._id, label: s.jobTitle || 'this screening' })}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Saved Job Match Detail Modal */}
      {selectedMatch && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedMatch(null)}>
          <div className="card" style={{ maxWidth: 760, width: '94%', maxHeight: '88vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>{selectedMatch.jobTitle || 'Job Match Report'}</h2>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Resume: {selectedMatch.resumeId?.originalFilename || selectedMatch.resumeId?.title || '—'} · {new Date(selectedMatch.createdAt).toLocaleString()}
                </p>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setSelectedMatch(null)} aria-label="Close"><X size={18} /></button>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 16, alignItems: 'center' }}>
              <span className="badge">Overall Match: {selectedMatch.matchScore}%</span>
              {selectedMatch.eligibilityScore != null && <span className="badge">Eligibility: {selectedMatch.eligibilityScore}%</span>}
              {selectedMatch.verdict && <span className="badge">{selectedMatch.verdict}</span>}
            </div>

            {selectedMatch.scoreExplanation && (
              <div className="fc-reason-box" style={{ marginTop: 14 }}>
                <ShieldCheck size={16} style={{ flex: '0 0 auto', marginTop: 2 }} />
                <span>{selectedMatch.scoreExplanation}</span>
              </div>
            )}

            <div className="grid grid-2" style={{ marginTop: 16 }}>
              <div>
                <h4 style={{ marginBottom: 8, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Check size={16} /> Matched Skills
                </h4>
                <div>{(selectedMatch.matchedSkills || []).length ? selectedMatch.matchedSkills.map((s) => <SkillBadge key={s} skill={s} />) : <span className="muted">None</span>}</div>
              </div>
              <div>
                <h4 style={{ marginBottom: 8, color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <X size={16} /> Missing Skills
                </h4>
                <div>{(selectedMatch.missingSkills || []).length ? selectedMatch.missingSkills.map((s) => <SkillBadge key={s} skill={s} />) : <span className="muted">None</span>}</div>
              </div>
            </div>

            {(selectedMatch.recommendations || []).length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h4 style={{ marginBottom: 8 }}>AI Recommendations</h4>
                <ol style={{ paddingLeft: 18, lineHeight: 1.8 }}>
                  {selectedMatch.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Saved Candidate Screening Detail Modal */}
      {selectedScreening && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedScreening(null)}>
          <div className="card" style={{ maxWidth: 840, width: '94%', maxHeight: '88vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>{selectedScreening.jobTitle}</h2>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Analyzed {selectedScreening.totalAnalyzed} resumes · Shortlisted {selectedScreening.returnedCount} · {new Date(selectedScreening.createdAt).toLocaleString()}
                </p>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setSelectedScreening(null)} aria-label="Close"><X size={18} /></button>
            </div>

            {(selectedScreening.uploadedFilenames || []).length > 0 && (
              <div style={{ marginTop: 14 }}>
                <strong style={{ fontSize: 13 }}>Uploaded Files:</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {selectedScreening.uploadedFilenames.map((fn, i) => <span key={i} className="badge">{fn}</span>)}
                </div>
              </div>
            )}

            <div className="grid" style={{ marginTop: 16, gap: 12 }}>
              {(selectedScreening.candidates || []).map((c, idx) => (
                <div key={c.id || idx} className="card" style={{ background: 'var(--card-soft)', padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <strong>#{c.rank || idx + 1} · {c.name}</strong>
                    <span className="badge">{c.match_score}% Match</span>
                  </div>
                  <p className="muted" style={{ margin: '4px 0 8px', fontSize: 13 }}>
                    File: {c.filename} {c.experience_years != null ? `· ${c.experience_years} yrs exp` : ''} {c.education ? `· ${c.education}` : ''}
                  </p>
                  {c.selection_reason && <p style={{ margin: '0 0 8px', fontSize: 13.5 }}>{c.selection_reason}</p>}
                  {(c.matched_skills || []).length > 0 && (
                    <div>{c.matched_skills.map((s) => <SkillBadge key={s} skill={s} />)}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {del && (
        <ConfirmDeleteModal
          title="Delete history item?"
          message={`Delete "${del.label}" from your history?`}
          onCancel={() => setDel(null)}
          onConfirm={doDelete}
          busy={busy}
        />
      )}
    </div>
  );
}
