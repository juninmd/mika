import { describe, expect, it } from 'vitest'
import { layerOf, MAX_ZOOM, moved, viewOf, zoomed } from '../map-view'

/** Where a place of the map ends up in the frame, in percent. */
function seenAt(map: number, view: Parameters<typeof layerOf>[1], place: { x: number; y: number }) {
  const { left, top, width, height } = layerOf(map, view)
  return { x: left + (place.x / 100) * width, y: top + (place.y / 100) * height }
}

describe('map view', () => {
  it.each([0.3, 1, 1.5, 4])('shows the whole map at first, whatever its shape (%s)', (map) => {
    const { left, top, width, height } = layerOf(map, { zoom: 1, center: { x: 90, y: 10 } })
    expect(Math.min(left, top)).toBeGreaterThanOrEqual(0)
    expect(left + width).toBeLessThanOrEqual(100.001)
    expect(top + height).toBeLessThanOrEqual(100.001)
  })

  it('puts a single place in the middle, and every place of many inside the frame', () => {
    const alone = seenAt(1, viewOf([{ x: 40, y: 60 }]), { x: 40, y: 60 })
    expect([alone.x, alone.y].map(Math.round)).toEqual([50, 50])
    const places = [
      { x: 5, y: 90 },
      { x: 30, y: 70 },
      { x: 12, y: 99 },
    ]
    for (const place of places) {
      const seen = seenAt(1.3, viewOf(places), place)
      expect(Math.min(seen.x, seen.y)).toBeGreaterThan(0)
      expect(Math.max(seen.x, seen.y)).toBeLessThan(100)
    }
  })

  it('stops at the edge, and comes back from it at once', () => {
    const corner = moved(1, { zoom: 2, center: { x: 50, y: 50 } }, 500, 500)
    expect(layerOf(1, corner)).toMatchObject({ left: -100, top: -100 })
    const back = moved(1, moved(1, corner, 500, 0), -10, 0)
    expect(layerOf(1, back).left).toBeCloseTo(-90)
  })

  it('does not zoom without end', () => {
    const view = { zoom: 1, center: { x: 50, y: 50 } }
    expect(zoomed(view, 0.1).zoom).toBe(1)
    expect(zoomed(view, 1000).zoom).toBe(MAX_ZOOM)
  })
})
