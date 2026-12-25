/** Seats rigid accessories on a surface: a piece placed by eye floats as soon as the camera turns. */

const sub = (a, b) => a.map((v, i) => v - b[i])
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => add([0, 0, 0], a, 1 / (Math.hypot(...a) || 1))
const at = (values, i, size = 3) => [...values.subarray(i * size, i * size + size)]

/** Distance along the ray and barycentric weights, or null (Möller–Trumbore, both faces). */
function hitTriangle(origin, direction, [a, b, c]) {
  const [e1, e2, s] = [sub(b, a), sub(c, a), sub(origin, a)]
  const h = cross(direction, e2)
  const det = dot(e1, h)
  if (Math.abs(det) < 1e-14) return null
  const q = cross(s, e1)
  const [u, v, distance] = [dot(s, h) / det, dot(direction, q) / det, dot(e2, q) / det]
  return u < 0 || v < 0 || u + v > 1 || distance <= 0 ? null : { distance, weights: [1 - u - v, u, v] }
}

/** Outermost surface point seen from `origin`: hair is many overlapping shells and only the last one shows. */
export function outermostHit(surfaces, origin, direction) {
  let best = null
  for (const surface of surfaces) {
    const { positions, indices } = surface
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [indices[t], indices[t + 1], indices[t + 2]]
      const hit = hitTriangle(
        origin,
        direction,
        corners.map((i) => at(positions, i)),
      )
      if (hit && hit.distance > (best?.distance ?? 0)) best = { ...hit, corners, surface }
    }
  }
  return best && { ...best, point: add(origin, direction, best.distance) }
}

export function centroid(positions) {
  const sum = [0, 0, 0]
  for (let i = 0; i < positions.length; i++) sum[i % 3] += positions[i]
  return sum.map((v) => v / (positions.length / 3))
}

/** Rotation taking unit vector `from` to `to`, applied to `v` (Rodrigues). */
function turn(v, from, to) {
  const axis = cross(from, to)
  const cos = dot(from, to)
  return add(add(add([0, 0, 0], v, cos), cross(axis, v)), axis, dot(axis, v) / (1 + cos))
}

/** Mean outward normal around a point: one hair strand's own normal would tip the piece sideways. */
function surfaceNormal(surfaces, origin, direction, spread) {
  const side = unit(cross(direction, [0, 1, 0]))
  const up = cross(side, direction)
  const probe = (u, v) =>
    outermostHit(surfaces, origin, unit(add(add(direction, side, u * spread), up, v * spread)))?.point
  const [left, right, low, high] = [probe(-1, 0), probe(1, 0), probe(0, -1), probe(0, 1)]
  if (!left || !right || !low || !high) return direction
  const normal = unit(cross(sub(right, left), sub(high, low)))
  return dot(normal, direction) < 0 ? normal.map((v) => -v) : normal
}

/** Only the faces around the ray: a hairdo has tens of thousands and the footprint casts hundreds of rays. */
function facing(surfaces, origin, direction) {
  return surfaces.map((surface) => {
    const ahead = (v) => dot(unit(sub(at(surface.positions, v), origin)), direction) > 0.8
    const indices = []
    for (let t = 0; t < surface.indices.length; t += 3) {
      const face = [surface.indices[t], surface.indices[t + 1], surface.indices[t + 2]]
      if (face.some(ahead)) indices.push(...face)
    }
    return { ...surface, indices }
  })
}

/**
 * Moves `pieces` (position/normal arrays that form one rigid accessory, edited in place) onto the
 * outermost surface along the ray from `origin`; `keepAngle` slides it without turning.
 */
export function seatOnSurface(pieces, everySurface, { origin, lift = 0, spread = 0.1, keepAngle = false }) {
  const all = Float32Array.from(pieces.flatMap(({ positions }) => [...positions]))
  const center = centroid(all)
  const direction = unit(sub(center, origin))
  const surfaces = facing(everySurface, origin, direction)
  const normal = keepAngle ? direction : surfaceNormal(surfaces, origin, direction, spread)
  const local = pieces.map(({ positions }) =>
    Array.from({ length: positions.length / 3 }, (_, i) => turn(sub(at(positions, i), center), direction, normal)),
  )
  // Rests on the highest strand under the footprint, so no strand cuts through the piece.
  const reach = local.flat().reduce((far, p) => {
    const foot = unit(add(sub(center, origin), sub(p, add([0, 0, 0], normal, dot(p, normal)))))
    const hit = outermostHit(surfaces, origin, foot)
    return hit ? Math.max(far, dot(sub(hit.point, origin), normal)) : far
  }, -Infinity)
  const depth = Math.min(...local.flat().map((p) => dot(p, normal)))
  const seat = add(center, normal, reach + lift - depth - dot(sub(center, origin), normal))
  for (const [k, { positions, normals }] of pieces.entries()) {
    for (const [i, p] of local[k].entries()) {
      positions.set(add(seat, p), i * 3)
      normals.set(turn(at(normals, i), direction, normal), i * 3)
    }
  }
}

/** The piece rides the strand it is clipped to, not the skull: weights of the hair right under it. */
export function skinToStrand(piece, surfaces, origin) {
  const hit = outermostHit(surfaces, origin, unit(sub(centroid(piece.positions), origin)))
  if (!hit) return
  const totals = new Map()
  for (const [k, vertex] of hit.corners.entries()) {
    for (let j = vertex * 4; j < vertex * 4 + 4; j++) {
      const bone = hit.surface.joints[j]
      totals.set(bone, (totals.get(bone) ?? 0) + hit.surface.weights[j] * hit.weights[k])
    }
  }
  const top = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 4)
  const total = top.reduce((sum, [, weight]) => sum + weight, 0)
  for (let i = 0; i < piece.joints.length; i++) {
    piece.joints[i] = top[i % 4]?.[0] ?? 0
    piece.weights[i] = (top[i % 4]?.[1] ?? 0) / total
  }
}

const BINS = 48

/** Widest radius per angle around a vertical axis, softened; bins without a vertex borrow from their neighbours. */
export function outlineAround(positions, axis, [low, high]) {
  const binOf = (x, z) => ((Math.atan2(z - axis.z, x - axis.x) / (Math.PI * 2) + 1) % 1) * BINS
  const raw = new Float32Array(BINS)
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]]
    if (y < low || y > high) continue
    const bin = Math.floor(binOf(x, z)) % BINS
    raw[bin] = Math.max(raw[bin], Math.hypot(x - axis.x, z - axis.z))
  }
  for (let gap = 0; gap < BINS / 2 && raw.includes(0); gap++) {
    const known = raw.slice()
    for (const [i, value] of known.entries())
      if (!value) raw[i] = Math.max(known[(i + 1) % BINS], known[(i + BINS - 1) % BINS])
  }
  const near = (values, i) => [-1, 0, 1].map((k) => values[(i + k + BINS) % BINS])
  const wide = raw.map((_, i) => Math.max(...near(raw, i)))
  const soft = wide.map((_, i) => near(wide, i).reduce((a, b) => a + b) / 3)
  return (x, z) => {
    const at = binOf(x, z)
    const bin = Math.floor(at) % BINS
    return soft[bin] + (soft[(bin + 1) % BINS] - soft[bin]) * (at % 1)
  }
}
