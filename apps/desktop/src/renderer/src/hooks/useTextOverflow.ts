import { type RefObject, useCallback, useEffect, useState } from 'react'

/** Slack for fractional scroll positions on scaled displays. */
const EDGE_PX = 2

/** `clipped`: the text does not fit its box. `below`: there is still text under the visible part. */
export function useTextOverflow(ref: RefObject<HTMLElement | null>, text: string) {
  const [state, setState] = useState({ clipped: false, below: false })
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const hidden = el.scrollHeight - el.clientHeight
    const next = { clipped: hidden > EDGE_PX, below: hidden - el.scrollTop > EDGE_PX }
    setState((prev) => (prev.clipped === next.clipped && prev.below === next.below ? prev : next))
  }, [ref])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `text` is trigger-only — new text changes the content height.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, text, measure])
  return { ...state, onScroll: measure }
}
