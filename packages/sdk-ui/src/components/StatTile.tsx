import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type StatTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info'

const VALUE_TONE: Record<StatTone, string> = {
  neutral: 'text-text-main',
  accent: 'text-text-main',
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
  info: 'text-text-main',
}

interface StatTileProps {
  label: string
  value: ReactNode
  hint?: string
  /** Kept for callers; the stat reads by its label, so no icon is drawn. */
  icon?: LucideIcon
  tone?: StatTone
  onClick?: () => void
  className?: string
}

/** A fact set in type, not in a card: label, value, optional hint. Only semantic tones color the value. */
export function StatTile({ label, value, hint, tone = 'neutral', onClick, className = '' }: StatTileProps) {
  const plain = typeof value === 'string' || typeof value === 'number'
  const body = (
    <>
      <span className="block text-caption text-text-muted">{label}</span>
      <span
        key={plain ? value : undefined}
        className={`mm-tick mt-0.5 block truncate text-lg font-semibold tabular-nums ${VALUE_TONE[tone]}`}
      >
        {value}
      </span>
      {hint && <span className="mt-0.5 block truncate text-caption text-text-subtle">{hint}</span>}
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`min-w-0 rounded-md text-left transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${className}`}
      >
        {body}
      </button>
    )
  }
  return (
    <div
      role="status"
      aria-label={plain ? `${label}: ${value}` : label}
      title={hint}
      className={`min-w-0 ${className}`}
    >
      {body}
    </div>
  )
}
