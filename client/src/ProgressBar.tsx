type ProgressBarProps = {
  label: string
  value: number
  max: number
  tone?: 'sales' | 'pricing' | 'revenue'
  className?: string
}

export function ProgressBar({
  label,
  value,
  max,
  tone = 'sales',
  className = '',
}: ProgressBarProps) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1
  const safeValue = Number.isFinite(value)
    ? Math.min(safeMax, Math.max(0, value))
    : 0
  const percent = (safeValue / safeMax) * 100

  return (
    <div
      className={`progress-track progress-${tone} ${className}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={safeValue}
      aria-valuetext={`${percent.toFixed(1)}%`}
      title={`${label}: ${percent.toFixed(1)}%`}
    >
      <span className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}
