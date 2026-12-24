import { clampPercent } from '@/utils/formatters'

interface ProgressRingProps {
  value: number
  size?: number
  strokeWidth?: number
  label: string
  sublabel?: string
}

export function ProgressRing({
  value,
  size = 96,
  strokeWidth = 8,
  label,
  sublabel,
}: ProgressRingProps) {
  const clamped = clampPercent(value)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
      }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id="lifeos-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7c8cff" />
            <stop offset="55%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#lifeos-ring-gradient)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 420ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <span
          className="tabular"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: size >= 92 ? '1.35rem' : '1rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            lineHeight: 1.05,
          }}
        >
          {clamped}%
        </span>
        {sublabel ? (
          <span
            style={{
              fontSize: '0.64rem',
              color: 'var(--text-muted)',
              marginTop: 2,
            }}
          >
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  )
}
