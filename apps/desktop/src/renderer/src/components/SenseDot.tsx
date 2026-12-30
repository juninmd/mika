import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import { Tooltip, useTooltipTrigger } from './ui/Tooltip'

export type SenseStatus = 'active' | 'idle' | 'off' | 'error'

const DOT_COLOR: Record<SenseStatus, string> = {
  active: 'var(--ok)',
  idle: 'var(--text-muted)',
  off: 'var(--surface-raise-strong)',
  error: 'var(--danger)',
}

interface SenseDotProps {
  icon: LucideIcon
  status: SenseStatus
  label: string
  detail?: string
  /** When set, the dot becomes a button (unmute, pause/resume, screen ask) with `activateLabel` in its name/tooltip. */
  onActivate?: () => void
  activateLabel?: string
  /** Toggle state for the button that controls a two-way switch (paused senses). */
  pressed?: boolean
}

function tooltipDetail(detail?: string, activateLabel?: string): string | undefined {
  if (detail && activateLabel && detail !== activateLabel) return `${detail} · ${activateLabel}`
  return detail ?? activateLabel
}

function motionFor(status: SenseStatus) {
  if (status === 'error') {
    return { animate: { x: [-2, 2, -2, 2, 0], opacity: 1 }, transition: { duration: 0.35, ease: 'easeInOut' as const } }
  }
  if (status === 'active') {
    return {
      animate: { opacity: [0.6, 1, 0.6] },
      transition: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' as const },
    }
  }
  return { animate: { opacity: 0.55 }, transition: {} }
}

function dotMotionFor(status: SenseStatus, color: string) {
  if (status === 'active') {
    return {
      animate: {
        scale: [1, 1.18, 1],
        boxShadow: [`0 0 4px ${color}`, `0 0 10px ${color}`, `0 0 4px ${color}`],
      },
      transition: { duration: 1.5 / 1.5, repeat: Infinity, ease: 'easeInOut' as const },
    }
  }
  if (status === 'error') {
    return { animate: { boxShadow: '0 0 8px var(--danger-soft)' }, transition: { duration: 0.3 } }
  }
  return { animate: { scale: 1, boxShadow: 'none' }, transition: { duration: 0.3 } }
}

export function SenseDot({ icon: Icon, status, label, detail, onActivate, activateLabel, pressed }: SenseDotProps) {
  const { visible, triggerProps } = useTooltipTrigger()

  const color = DOT_COLOR[status]
  const className = 'relative flex flex-col items-center gap-0.5'
  const iconMotion = motionFor(status)
  const dotMotion = dotMotionFor(status, color)
  const inner = (
    <>
      <motion.span
        className="flex text-text-muted"
        aria-hidden="true"
        animate={iconMotion.animate}
        transition={iconMotion.transition}
      >
        <Icon size={14} />
      </motion.span>

      <motion.span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
        animate={dotMotion.animate}
        transition={dotMotion.transition}
      />

      <Tooltip label={label} detail={tooltipDetail(detail, activateLabel)} visible={visible} />
    </>
  )

  if (onActivate) {
    return (
      <button
        type="button"
        {...triggerProps}
        onClick={onActivate}
        aria-pressed={pressed}
        aria-label={activateLabel ? `${label}. ${activateLabel}` : label}
        className={`${className} cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
      >
        {inner}
      </button>
    )
  }

  return (
    <div className={className} {...triggerProps} role="status" aria-label={label}>
      {inner}
    </div>
  )
}
