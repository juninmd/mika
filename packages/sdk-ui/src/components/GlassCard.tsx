import type { ReactNode } from 'react'
import { MOTION_CLASS } from '../motion'
import { cn } from '../utils/cn'
import { useAccent } from './AccentContext'

interface GlassCardProps {
  span?: 'full' | 1 | 2

  accent?: boolean

  accentHue?: number

  className?: string

  hover?: boolean

  /** @deprecated Glow was removed; the prop is ignored. */
  glow?: boolean

  /** Stable hook for E2E specs. */
  'data-testid'?: string

  children: ReactNode
}

export function GlassCard({
  span,
  accent,
  accentHue: accentHueProp,
  className = '',
  hover = true,
  'data-testid': testId,
  children,
}: GlassCardProps) {
  const inheritedHue = useAccent()
  const accentHue = accentHueProp ?? inheritedHue
  const spanClass =
    span === 'full' ? 'col-span-full basis-full!' : span === 2 ? 'col-span-2 grow-2!' : span === 1 ? 'col-span-1' : ''
  return (
    <div
      className={cn(
        // Grouped by surface tint, not by a bordered cage: cards sit inside sections without nesting boxes.
        'group relative rounded-lg bg-surface-raise p-4 shadow-soft',
        MOTION_CLASS.interactive,
        spanClass,
        accent && 'bg-accent-soft',
        hover && 'hover:bg-surface-raise-strong hover:shadow-card',
        className,
      )}
      data-accent-hue={accentHue}
      data-testid={testId}
    >
      {children}
    </div>
  )
}
