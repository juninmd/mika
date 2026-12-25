import { useI18n } from '../../src/hooks/useI18n'
import type { AcpUsage } from '../../src/lib/acp-usage'
import { useAcpStore } from '../../src/store/useAcpStore'

const RADIUS = 6
const LENGTH = 2 * Math.PI * RADIUS

function toneClass(percent: number): string {
  if (percent >= 90) return 'text-danger'
  return percent >= 75 ? 'text-warn' : 'text-accent'
}

function describe(usage: AcpUsage, locale: string, t: ReturnType<typeof useI18n>['t']): string {
  const tokens = (value: number) => value.toLocaleString(locale, { notation: 'compact', maximumSignificantDigits: 3 })
  const context = t('settings.acp.header.context', { used: tokens(usage.used), size: tokens(usage.size) })
  if (!usage.cost) return context
  const { amount, currency } = usage.cost
  const cost = amount.toLocaleString(locale, { style: 'currency', currency })
  return `${context} · ${t('settings.acp.header.cost', { cost })}`
}

/** How full the agent's context window is; hidden for agents that do not report it. */
export function AcpUsageMeter({ sessionId }: { sessionId: string }) {
  const { t, locale } = useI18n()
  const usage = useAcpStore((state) => state.usage[sessionId])
  if (!usage) return null
  const percent = Math.round((usage.used / usage.size) * 100)
  const label = describe(usage, locale, t)
  return (
    <span
      data-testid="acp-usage"
      title={label}
      className="inline-flex shrink-0 items-center gap-1.5 text-caption tabular-nums text-text-muted"
    >
      <svg viewBox="0 0 16 16" className={`size-4 -rotate-90 ${toneClass(percent)}`} aria-hidden="true">
        <circle cx="8" cy="8" r={RADIUS} fill="none" strokeWidth="2.5" className="stroke-border-strong" />
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeDasharray={`${(percent / 100) * LENGTH} ${LENGTH}`}
        />
      </svg>
      <span aria-hidden="true">{percent}%</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}
