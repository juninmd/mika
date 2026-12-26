import { useI18n } from '../hooks/useI18n'

export function AlertTriangleIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3.05h16.94a2 2 0 0 0 1.71-3.05l-8.47-14.14a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  )
}

/** The exact call, never folded nor cut: the summary is AI-written, and this is what will actually run. */
export function ExactAction({ toolName, args }: { toolName: string; args: Record<string, unknown> }) {
  const { t } = useI18n()
  return (
    <div
      data-testid="exact-action"
      className="max-h-40 overflow-y-auto rounded-lg border border-border-subtle bg-surface-sunken px-3 py-1.5 text-caption leading-snug text-text-main"
    >
      <p className="text-text-muted">
        {t('shell.approval.wants')} <span className="font-semibold text-accent">{toolName}</span>
      </p>
      {Object.entries(args).map(([key, value]) => (
        <p key={key} className="whitespace-pre-wrap break-words tabular-nums">
          {`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`}
        </p>
      ))}
    </div>
  )
}

/** Remaining time as a ring that drains; the numeric `role="timer"` line stays the accessible source. */
export function ApprovalCountdownRing({ remaining, total }: { remaining: number; total: number }) {
  const radius = 9
  const circumference = 2 * Math.PI * radius
  const fraction = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false" className="shrink-0">
      <circle cx="11" cy="11" r={radius} fill="none" strokeWidth="2.5" className="stroke-border-strong" />
      <circle
        cx="11"
        cy="11"
        r={radius}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - fraction)}
        transform="rotate(-90 11 11)"
        className="stroke-warn transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
  )
}
