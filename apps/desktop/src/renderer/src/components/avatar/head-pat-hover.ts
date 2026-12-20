// Head pat by stroking: the cursor moving over the head for a while counts as a pat, no click needed
// (idea from Puppet's HeadpatController, MIT, Copyright (c) 2026 Somme4096).

/** Stroking time over the head that makes one pat. */
export const PAT_STROKE_MS = 1200
/** A gap between moves longer than this is a pause, not stroking; moves follow frames, so a busy renderer spaces them out. */
const STROKE_GAP_MS = 600
/** One pat per stroke: keeping on stroking pats again only after this. */
export const PAT_REARM_MS = 2500

export class HeadPatHover {
  private stroked = 0
  private lastMoveAt = Number.NEGATIVE_INFINITY
  private lastPatAt = Number.NEGATIVE_INFINITY

  /** One pointer move; true when it completes a pat. */
  move(onHead: boolean, now: number): boolean {
    if (!onHead) {
      this.stroked = 0
      this.lastMoveAt = Number.NEGATIVE_INFINITY
      return false
    }
    const gap = now - this.lastMoveAt
    this.lastMoveAt = now
    // A resting cursor fires no moves: a pause drains the stroke instead of counting toward it.
    if (gap > STROKE_GAP_MS) {
      this.stroked = Math.max(0, this.stroked - (gap - STROKE_GAP_MS) * 2)
      return false
    }
    this.stroked += gap
    if (this.stroked < PAT_STROKE_MS || now - this.lastPatAt < PAT_REARM_MS) return false
    this.stroked = 0
    this.lastPatAt = now
    return true
  }
}

/** Wires stroke detection to an avatar surface; `isHead` takes canvas fractions (0..1). */
export function attachHeadPatHover(
  target: HTMLElement,
  isHead: (xFrac: number, yFrac: number) => boolean,
  onPat: (event: PointerEvent) => void,
): () => void {
  const hover = new HeadPatHover()
  const onMove = (event: PointerEvent) => {
    // A held button is a window drag, not a pat.
    if (event.buttons !== 0) return
    const bounds = target.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const onHead = isHead((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height)
    if (hover.move(onHead, event.timeStamp)) onPat(event)
  }
  const onLeave = (event: PointerEvent) => {
    hover.move(false, event.timeStamp)
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerleave', onLeave)
  return () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerleave', onLeave)
  }
}
