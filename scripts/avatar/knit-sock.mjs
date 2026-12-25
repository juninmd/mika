/**
 * Knits a sock anew over the leg it covers, down to inside the shoe: the old one was two walls of loose strips, torn at the hem and split down the shin.
 */
import { smooth } from '../generators/haru-warp.mjs'
import { outermostHit } from '../generators/vrm-fit.mjs'

const COLUMNS = 48
const BOTTOM = 0.066
const ROW = 0.01
/** Below the hem, where the light stripe runs. */
const STRIPE = [0.028, 0.009]

const range = (values) =>
  values.reduce(([low, high], v) => [Math.min(low, v), Math.max(high, v)], [Infinity, -Infinity])

/** Rows from the shoe up to the hem, with one on each side of the stripe. */
function heights(top) {
  const [low, high] = STRIPE.map((below) => top - below)
  const count = Math.round((low - BOTTOM) / ROW)
  const knit = Array.from({ length: count }, (_, i) => BOTTOM + ((low - BOTTOM) * i) / count)
  return [...knit, low, (low + high) / 2, high, top - 0.003, top]
}

/** Middle of the leg at each height; the heel and the instep do not pull it. */
function middleOf({ positions }, y) {
  const at = Math.max(y, 0.13)
  const near = [...positions.keys()].filter((i) => i % 3 === 1 && Math.abs(positions[i] - at) < 0.025)
  const [x, z] = [-1, 1].map((k) => range(near.map((i) => positions[i + k])))
  return [(x[0] + x[1]) / 2, y, (z[0] + z[1]) / 2]
}

/** Faces that cross a height, the only ones a level ray can meet. */
function levelWith({ positions, indices }, y) {
  const faces = []
  for (let t = 0; t < indices.length; t += 3) {
    const face = [indices[t], indices[t + 1], indices[t + 2]]
    const [low, high] = range(face.map((i) => positions[i * 3 + 1]))
    if (low <= y && high >= y) faces.push(...face)
  }
  return faces
}

function influences({ corners, weights, surface }) {
  const totals = new Map()
  corners.forEach((vertex, k) => {
    for (let j = vertex * 4; j < vertex * 4 + 4; j++)
      totals.set(surface.joints[j], (totals.get(surface.joints[j]) ?? 0) + surface.weights[j] * weights[k])
  })
  return [...totals]
}

/** What the old sock measured at one height, all the way around; a crack takes the reading beside it. */
function measureRow(pieces, y) {
  const middle = middleOf(pieces[0], y)
  const surfaces = pieces.map((piece) => ({ ...piece, indices: levelWith(piece, y) }))
  const hits = Array.from({ length: COLUMNS }, (_, c) => {
    const angle = (c / COLUMNS) * Math.PI * 2
    return outermostHit(surfaces, middle, [Math.cos(angle), 0, Math.sin(angle)])
  })
  const found = (c) => {
    for (let k = 0; k < COLUMNS; k++) {
      const hit = hits[(c + (k % 2 ? -1 : 1) * Math.ceil(k / 2) + COLUMNS) % COLUMNS]
      if (hit) return hit
    }
    throw new Error(`no sock at ${y}`)
  }
  const around = Array.from({ length: COLUMNS }, (_, c) => found(c))
  return { y, middle, radius: around.map((hit) => hit.distance), skin: around.map(influences) }
}

/** Evens out the facets of the old mesh. */
function soften(rows) {
  const before = rows.map(({ radius }) => radius)
  rows.forEach((row, r) => {
    row.radius = before[r].map((own, c) => {
      const sides = before[r][(c + 1) % COLUMNS] + before[r][(c + COLUMNS - 1) % COLUMNS]
      const ends = (before[r - 1]?.[c] ?? own) + (before[r + 1]?.[c] ?? own)
      return own * 0.4 + sides * 0.15 + ends * 0.15
    })
  })
}

const place = ({ y, middle, radius }, c) => {
  const angle = (c / COLUMNS) * Math.PI * 2
  const r = radius[(c + COLUMNS) % COLUMNS]
  return [middle[0] + Math.cos(angle) * r, y, middle[2] + Math.sin(angle) * r]
}

/** Taken from the whole tube: worked out piece by piece, the ink contour broke where the stripe begins. */
function normalAt(rows, r, c) {
  const [up, down] = [rows[r + 1] ?? rows[r], rows[r - 1] ?? rows[r]].map((row) => place(row, c))
  const [ahead, behind] = [place(rows[r], c + 1), place(rows[r], c - 1)]
  const [rise, run] = [up.map((v, k) => v - down[k]), ahead.map((v, k) => v - behind[k])]
  const normal = [0, 1, 2].map((k) => rise[(k + 1) % 3] * run[(k + 2) % 3] - rise[(k + 2) % 3] * run[(k + 1) % 3])
  return normal.map((v) => v / Math.hypot(...normal))
}

const ringOf = (rows, r, side) =>
  Array.from({ length: COLUMNS + 1 }, (_, c) => ({
    place: place(rows[r], c),
    normal: normalAt(rows, r, c),
    // Same scale as the old map: the pattern of the knit does not change size.
    uv: [0.5 + side * (0.27 + (c / COLUMNS) * 0.225), 1.06 - rows[r].y * 0.68],
    skin: rows[r].skin[c % COLUMNS],
  }))

function bandFaces(row) {
  return Array.from({ length: COLUMNS }, (_, c) => {
    const a = row * (COLUMNS + 1) + c
    const b = a + COLUMNS + 1
    return [a, b, a + 1, a + 1, b, b + 1]
  }).flat()
}

/** Swaps the whole mesh of a piece for its share of the new tube. */
function replace(piece, points, bands, setWeights) {
  piece.positions = Float32Array.from(points.flatMap((point) => point.place))
  piece.normals = Float32Array.from(points.flatMap(({ normal }) => normal))
  piece.uvs = Float32Array.from(points.flatMap(({ uv }) => uv))
  piece.joints = new Uint16Array(points.length * 4)
  piece.weights = new Float32Array(points.length * 4)
  for (const [i, { skin }] of points.entries()) setWeights(piece, i, skin)
  piece.indices = bands.flatMap(bandFaces)
}

/** Rewrites the pair [knit, stripe] of one leg; `setWeights` keeps the strongest bones of each vertex. */
export function knitSock(pieces, side, setWeights) {
  const [knit, stripe] = pieces
  const [, top] = range(knit.positions.filter((_, i) => i % 3 === 1))
  // Measured a little under the hem, where the torn cloth still goes all the way around.
  const rows = heights(top).map((y) => ({ ...measureRow(pieces, Math.min(y, top - 0.008)), y }))
  for (let pass = 0; pass < 3; pass++) soften(rows)
  // Pressed against the collar, the ink of the shoe came through the knit in slivers.
  for (const row of rows) row.radius = row.radius.map((r) => r - 0.004 * (1 - smooth(row.y, 0.1, 0.13)))
  // The hem turns in to the skin, so no gap shows from above.
  const hem = rows.at(-1)
  rows.push({ ...hem, y: top - 0.001, radius: hem.radius.map((r) => r - 0.007) })

  const points = rows.flatMap((_, r) => ringOf(rows, r, side))
  const bands = rows.slice(1).map((_, row) => row)
  const striped = (row) => row === rows.length - 6 || row === rows.length - 5
  replace(
    knit,
    points,
    bands.filter((row) => !striped(row)),
    setWeights,
  )
  replace(stripe, points, bands.filter(striped), setWeights)
}
