import { describe, expect, it } from 'vitest'
import { HeadPatHover, PAT_REARM_MS, PAT_STROKE_MS } from '../head-pat-hover'

/** Strokes the head with a move every `stepMs` for `durationMs`; returns the pat timestamps. */
function stroke(hover: HeadPatHover, start: number, durationMs: number, stepMs = 50, onHead = true): number[] {
  const pats: number[] = []
  for (let t = start; t <= start + durationMs; t += stepMs) if (hover.move(onHead, t)) pats.push(t)
  return pats
}

describe('HeadPatHover', () => {
  it('stroking the head long enough is one pat', () => {
    const pats = stroke(new HeadPatHover(), 0, PAT_STROKE_MS + 100)
    expect(pats).toHaveLength(1)
    expect(pats[0]).toBeGreaterThanOrEqual(PAT_STROKE_MS)
  })

  it('a quick pass over the head is not a pat', () => {
    expect(stroke(new HeadPatHover(), 0, PAT_STROKE_MS / 2)).toEqual([])
  })

  it('moving elsewhere on the avatar never pats', () => {
    expect(stroke(new HeadPatHover(), 0, 5000, 50, false)).toEqual([])
  })

  it('leaving the head resets the stroke', () => {
    const hover = new HeadPatHover()
    stroke(hover, 0, PAT_STROKE_MS - 200)
    hover.move(false, PAT_STROKE_MS)
    expect(stroke(hover, PAT_STROKE_MS + 50, 400)).toEqual([])
  })

  it('a cursor resting on the head does not keep counting', () => {
    const hover = new HeadPatHover()
    stroke(hover, 0, PAT_STROKE_MS - 200)
    // Resting for 2 s fires no moves; the next ones resume a drained stroke.
    expect(stroke(hover, PAT_STROKE_MS + 2000, 300)).toEqual([])
  })

  it('a busy renderer that delivers moves every 400 ms still pats', () => {
    expect(stroke(new HeadPatHover(), 0, PAT_STROKE_MS * 2, 400)).toHaveLength(1)
  })

  it('stroking on pats again only after the re-arm delay', () => {
    const pats = stroke(new HeadPatHover(), 0, PAT_STROKE_MS * 4)
    expect(pats.length).toBeGreaterThanOrEqual(2)
    expect((pats[1] ?? 0) - (pats[0] ?? 0)).toBeGreaterThanOrEqual(PAT_REARM_MS)
  })
})
