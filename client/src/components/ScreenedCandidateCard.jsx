import {
  Briefcase,
  CheckCircle2,
  AlertCircle,
  Download,
  Eye,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  FileText
} from 'lucide-react';
import SkillBadge from './SkillBadge.jsx';

const GRADS = ['var(--grad-primary)', 'var(--grad-cool)', 'var(--grad-warm)', 'var(--grad-lime)', 'var(--grad-sunset)'];

function gradFor(text = '') {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return GRADS[h % GRADS.length];
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || 'C';
}

function scoreStyle(score) {
  if (score >= 75) return { background: 'var(--grad-lime)' };
  if (score >= 55) return { background: 'var(--grad-primary)' };
  if (score >= 35) return { background: 'var(--grad-warm)' };
  return { background: 'linear-gradient(135deg,#ef4444,#b91c1c)' };
}

const BREAKDOWN_LABELS = [
  ['skills', 'Skills'],
  ['experience', 'Experience'],
  ['education', 'Education'],
  ['location', 'Location'],
  ['content', 'Resume Fit']
];

export default function ScreenedCandidateCard({ candidate, requiredExperience, onPreviewPdf, onDownloadPdf, downloading }) {
  const expText = candidate.experience_years == null ? 'Not stated' : `${candidate.experience_years} yrs`;
  const reqExpText = requiredExperience ? ` (Req: ${requiredExperience})` : '';
  const eduText = candidate.education || candidate.education_level || 'Not stated';
  const contact = candidate.contact || {};

  return (
    <div className="card fc-candidate-card">
      <div className="candidate-head">
        <span className="fc-rank-badge">#{candidate.rank}</span>
        <span className="avatar" style={{ background: gradFor(candidate.name) }}>
          {initials(candidate.name)}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 18, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {candidate.name}
          </h3>
          <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>
            {candidate.job_title || candidate.filename}
          </span>
        </div>
        <span className="match-pill" style={scoreStyle(candidate.match_score)}>
          {candidate.match_score}% Match
        </span>
      </div>

      <div className="match-meta">
        <span className="m">
          <Briefcase size={15} /> {expText}{reqExpText}
        </span>
        <span className="m">
          <GraduationCap size={15} /> {eduText}
        </span>
        <span className="m">
          <MapPin size={15} /> {candidate.location || 'Not stated'}
        </span>
      </div>

      {(contact.email || contact.phone) && (
        <div className="fc-contact-row">
          {contact.email && (
            <a className="badge" href={`mailto:${contact.email}`}>
              <Mail size={13} /> {contact.email}
            </a>
          )}
          {contact.phone && (
            <span className="badge">
              <Phone size={13} /> {contact.phone}
            </span>
          )}
        </div>
      )}

      <div className="score-bars">
        {BREAKDOWN_LABELS.map(([key, label]) => {
          const val = candidate.breakdown?.[key];
          if (val == null) return null;
          return (
            <div className="row" key={key}>
              <span className="muted">{label}</span>
              <span className="mini-progress"><div style={{ width: `${val}%` }} /></span>
              <span style={{ textAlign: 'right', fontWeight: 700 }}>{val}%</span>
            </div>
          );
        })}
      </div>

      <div className="fc-skills-compare">
        <div>
          <div className="fc-section-label">Matching Skills ({candidate.matched_skills?.length || 0})</div>
          {candidate.matched_skills?.length ? (
            <div>{candidate.matched_skills.map((s) => <SkillBadge key={s} skill={s} />)}</div>
          ) : (
            <span className="muted" style={{ fontSize: 13 }}>None matched directly</span>
          )}
        </div>
        <div>
          <div className="fc-section-label">Missing Skills ({candidate.missing_skills?.length || 0})</div>
          {candidate.missing_skills?.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {candidate.missing_skills.slice(0, 6).map((s) => (
                <span key={s} className="badge fc-missing-badge">{s}</span>
              ))}
              {candidate.missing_skills.length > 6 && (
                <span className="badge">+{candidate.missing_skills.length - 6}</span>
              )}
            </div>
          ) : (
            <span className="muted" style={{ fontSize: 13 }}>No missing required skills</span>
          )}
        </div>
      </div>

      <div className="fc-insights-grid">
        <div className="fc-insight-box">
          <div className="fc-section-label" style={{ color: 'var(--green)' }}>
            <CheckCircle2 size={13} /> Strengths
          </div>
          <ul className="fc-bullet-list">
            {(candidate.strengths || []).map((s, idx) => <li key={idx}>{s}</li>)}
          </ul>
        </div>
        <div className="fc-insight-box">
          <div className="fc-section-label" style={{ color: 'var(--amber)' }}>
            <AlertCircle size={13} /> Gaps / Weaknesses
          </div>
          <ul className="fc-bullet-list">
            {(candidate.weaknesses || []).map((w, idx) => <li key={idx}>{w}</li>)}
          </ul>
        </div>
      </div>

      {candidate.selection_reason && (
        <div className="fc-reason-box">
          <Sparkles size={15} style={{ flex: '0 0 auto', marginTop: 2 }} />
          <div>
            <strong>AI Selection Reason: </strong>
            <span>{candidate.selection_reason}</span>
          </div>
        </div>
      )}

      <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
        <FileText size={14} /> {candidate.filename}
      </div>

      <div className="candidate-actions">
        <button type="button" className="btn btn-primary" onClick={() => onPreviewPdf(candidate)}>
          <Eye size={15} /> Preview PDF
        </button>
        <button type="button" className="btn" onClick={() => onDownloadPdf(candidate)} disabled={downloading}>
          <Download size={15} /> {downloading ? 'Downloading…' : 'Download PDF'}
        </button>
      </div>
    </div>
  );
}

