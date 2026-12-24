/** Geometry of a pie wheel in a 100×100 box: slice 0 is centred at the top, the rest go clockwise. */
export const WHEEL_CENTER = 50
export const WHEEL_OUTER = 49
export const WHEEL_INNER = 19
/** Degrees left open between neighbours. */
const GAP = 1.6

function polar(radius: number, degrees: number): { x: number; y: number } {
  const rad = ((degrees - 90) * Math.PI) / 180
  return { x: WHEEL_CENTER + Math.cos(rad) * radius, y: WHEEL_CENTER + Math.sin(rad) * radius }
}

export function sliceCenter(index: number, count: number, radius = (WHEEL_INNER + WHEEL_OUTER) / 2) {
  return polar(radius, (index * 360) / count)
}

export function slicePath(index: number, count: number): string {
  const middle = (index * 360) / count
  const half = 180 / count
  const point = (radius: number, degrees: number) => {
    const { x, y } = polar(radius, degrees)
    return `${x.toFixed(2)} ${y.toFixed(2)}`
  }
  // The same gap in length needs a wider angle on the inner rim, or the slices fan apart.
  const innerGap = (GAP * WHEEL_OUTER) / WHEEL_INNER / 2
  const from = middle - half
  const to = middle + half
  return [
    `M ${point(WHEEL_OUTER, from + GAP / 2)}`,
    `A ${WHEEL_OUTER} ${WHEEL_OUTER} 0 0 1 ${point(WHEEL_OUTER, to - GAP / 2)}`,
    `L ${point(WHEEL_INNER, to - innerGap)}`,
    `A ${WHEEL_INNER} ${WHEEL_INNER} 0 0 0 ${point(WHEEL_INNER, from + innerGap)}`,
    'Z',
  ].join(' ')
}

/**
 * Slice the pointer aims at, from its offset to the wheel's centre and the wheel's size in pixels.
 * `null` in the hub. No outer limit: like in the game, a fast flick past the rim still counts.
 */
export function aimedSlice(dx: number, dy: number, size: number, count: number): number | null {
  if (!(Math.hypot(dx, dy) > (size * WHEEL_INNER) / 100)) return null
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI + 90
  return Math.round((((degrees % 360) + 360) % 360) / (360 / count)) % count
}

/** Is the pointer on the wheel at all (hub included)? */
export function insideWheel(dx: number, dy: number, size: number): boolean {
  return Math.hypot(dx, dy) <= (size * WHEEL_OUTER) / 100
}
