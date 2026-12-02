const PALETTE = [
  ['#1d4ed8', '#eff6ff'],
  ['#0369a1', '#f0f9ff'],
  ['#0f766e', '#f0fdfa'],
  ['#047857', '#ecfdf5'],
  ['#b45309', '#fffbeb'],
  ['#334155', '#f1f5f9']
];

function pick(skill = '') {
  let h = 0;
  for (let i = 0; i < skill.length; i++) h = (h * 31 + skill.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function SkillBadge({ skill }) {
  const [fg, bg] = pick(String(skill));
  return (
    <span className="badge" style={{ color: fg, background: bg, border: `1px solid ${fg}33` }}>
      {skill}
    </span>
  );
}

export default SkillBadge;
