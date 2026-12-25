/** Closes the hairline slits left where a garment was cut and never sewn: the ink contour filled them with black. */
import { point } from './mesh-seams.mjs'

const dot = (a, b) => a.reduce((sum, value, k) => sum + value * b[k], 0)
const unit = (v) => v.map((value) => value / (Math.hypot(...v) || 1))
const minus = (a, b) => a.map((value, k) => value - b[k])

/** So close that the direction between two lips is only noise. */
const TOUCHING = 0.0008

/** Every distinct place of the garment, lip by lip, with the vertices stacked on it in any of its pieces. */
function placesOf(pieces) {
  const places = new Map()
  for (const piece of pieces) {
    for (const i of new Set(piece.indices)) {
      const [at, normal] = [point(piece.positions, i), unit(point(piece.normals, i))]
      const key = [...at.map((v) => Math.round(v * 2e4)), ...normal.map((v) => Math.round(v * 3))].join()
      if (!places.has(key)) places.set(key, { at, normal, members: [] })
      places.get(key).members.push({ piece, i })
    }
  }
  return [...places.values()]
}

/** The two lips of a slit look at each other across the gap; cloth that only lies close by does not. */
function facing(p, q, across, gap) {
  const turn = dot(p.normal, q.normal)
  // Opposite normals are the outside of one lip and the lining of the other.
  if (turn < -0.5) return false
  const way = unit(across)
  return gap < TOUCHING ? turn < 0.5 : dot(p.normal, way) > 0.25 && dot(q.normal, way) < -0.25
}

function lips(places, reach) {
  const sorted = places.toSorted((a, b) => a.at[1] - b.at[1])
  return sorted.flatMap((p, i) => {
    const pairs = []
    for (let j = i + 1; j < sorted.length && sorted[j].at[1] - p.at[1] < reach; j++) {
      const q = sorted[j]
      const across = minus(q.at, p.at)
      const gap = Math.hypot(...across)
      if (gap < reach && facing(p, q, across, gap)) pairs.push({ p, q, gap })
    }
    return pairs
  })
}

/** Bones of both lips, half each: with their own weights the slit would open again as she moves. */
function sharedSkin(p, q) {
  const totals = new Map()
  for (const { members } of [p, q]) {
    const [{ piece, i }] = members
    for (let j = i * 4; j < i * 4 + 4; j++)
      totals.set(piece.joints[j], (totals.get(piece.joints[j]) ?? 0) + piece.weights[j] / 2)
  }
  return [...totals]
}

const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]

/** The walls of a slit stand on edge between the two sides of the cloth; once closed, only their ink would show. */
function dropWalls(piece, sewn) {
  const walls = (face) => {
    const joined = face.filter((i) => sewn.has(i))
    if (joined.length === 0) return false
    const [a, b, c] = face.map((i) => point(piece.positions, i))
    const facing = unit(cross(minus(b, a), minus(c, a)))
    return joined.every((i) => Math.abs(dot(facing, point(piece.normals, i))) < 0.5)
  }
  const kept = []
  for (let t = 0; t < piece.indices.length; t += 3) {
    const face = [...piece.indices.slice(t, t + 3)]
    if (!walls(face)) kept.push(...face)
  }
  piece.indices = kept
}

function moveTo({ members }, { at, normal, skin }, setWeights) {
  for (const { piece, i } of members) {
    piece.positions.set(at, i * 3)
    piece.normals.set(normal, i * 3)
    setWeights(piece, i, skin)
  }
}

/** Joins each point of a lip to the closest one in front of it. */
export function closeSlits(pieces, reach, setWeights) {
  const seam = new Map()
  for (const { p, q } of lips(placesOf(pieces), reach).sort((a, b) => a.gap - b.gap)) {
    // One lip may have more points than the other: the spare ones go where their partner went.
    const stitch = seam.get(p) ??
      seam.get(q) ?? {
        at: p.at.map((v, k) => (v + q.at[k]) / 2),
        normal: unit(p.normal.map((v, k) => v + q.normal[k])),
        skin: sharedSkin(p, q),
      }
    for (const lip of [p, q].filter((lip) => !seam.has(lip))) {
      seam.set(lip, stitch)
      moveTo(lip, stitch, setWeights)
    }
  }
  const joined = [...seam.keys()].flatMap(({ members }) => members)
  for (const piece of pieces) dropWalls(piece, new Set(joined.filter((m) => m.piece === piece).map(({ i }) => i)))
}
