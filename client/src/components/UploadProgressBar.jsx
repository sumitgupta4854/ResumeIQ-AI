const RING_SIZE = 42;
const STROKE_WIDTH = 2.5;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function UploadProgressBar({
  status = 'idle',
  stage = '',
  percent = 0
}) {
  if (!status || status === 'idle' || status === 'error') return null;

  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const strokeDashoffset = CIRCUMFERENCE * (1 - pct / 100);
  const a11yText = stage ? `${stage} (${pct}%)` : `${pct}%`;

  return (
    <div
      className="upload-circle-indicator"
      onClick={(e) => e.stopPropagation()}
      role="progressbar"
      title={a11yText}
      data-stage={stage || status}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={a11yText}
    >
      <svg
        className="upload-circle-svg"
        width={RING_SIZE}
        height={RING_SIZE}
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
      >
        <circle
          className="upload-circle-track"
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          strokeWidth={STROKE_WIDTH}
        />
        <circle
          className="upload-circle-fill"
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          strokeWidth={STROKE_WIDTH}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <span className="upload-circle-pct">{pct}%</span>
    </div>
  );
}
