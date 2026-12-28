import type { WidgetLeaving } from '@mika/sdk/contracts'
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/effect-quality'

/**
 * How long until the card leaves by itself. Full and still while the owner reads it. Animated from here
 * and not in CSS: the reduced-motion rule ends every CSS animation at once, and an empty bar would say
 * the card is leaving now; there it goes down in a few steps instead.
 */
export function LeavingBar({ left, total, held }: WidgetLeaving) {
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (held) return
    const animation = barRef.current?.animate(
      [{ transform: `scaleX(${total > 0 ? left / total : 0})` }, { transform: 'scaleX(0)' }],
      { duration: left, easing: prefersReducedMotion() ? 'steps(6)' : 'linear', fill: 'forwards' },
    )
    return () => animation?.cancel()
  }, [left, total, held])

  return (
    <div
      aria-hidden="true"
      data-leaving={held ? 'held' : 'running'}
      className="mt-3 h-1 overflow-hidden rounded-full bg-surface-raise-strong"
    >
      <div ref={barRef} className="size-full origin-left rounded-full bg-accent" />
    </div>
  )
}
