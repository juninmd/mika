/** Mends the seams of a mesh opened by vrm-edit.mjs: torn edges and split normals, which the ink contour turns into lines. */
const minus = (a, b) => a.map((value, k) => value - b[k])
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
export const point = (positions, i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]

const placeOf = (positions, i) =>
  point(positions, i)
    .map((v) => Math.round(v * 2e4))
    .join()

/** Points of the open edges below `top`, each with every vertex stacked on it and its neighbours along the edge. */
function openEdges({ positions, indices }, top) {
  const uses = new Map()
  const stacked = Map.groupBy(new Set(indices), (i) => placeOf(positions, i))
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [0, 1, 2].map((k) => placeOf(positions, indices[t + k]))
    for (let k = 0; k < 3; k++) {
      const edge = [corners[k], corners[(k + 1) % 3]].sort().join('|')
      uses.set(edge, (uses.get(edge) ?? 0) + 1)
    }
  }
  const rim = new Map()
  for (const [edge, count] of uses) {
    const ends = edge.split('|')
    if (count !== 1 || ends.some((end) => point(positions, stacked.get(end)[0])[1] > top)) continue
    ends.forEach((end, k) => {
      if (!rim.has(end))
        rim.set(end, { at: point(positions, stacked.get(end)[0]), all: stacked.get(end), next: new Set() })
      rim.get(end).next.add(ends[1 - k])
    })
  }
  return rim
}

/** Two edges almost touching let the contour behind draw a line between them: sews each point to its partner. */
export function sewEdges(piece, top, reach) {
  // Where three edges meet, the third only finds its partner after the first two are one.
  while (sewPairs(piece, top, reach)) {}
  closeTriangles(piece, top)
}

/** Where one edge had an extra point, sewing leaves a hole of a single face; the sock is single-sided, so it faces out. */
function closeTriangles(piece, top) {
  const rim = openEdges(piece, top)
  for (const [a, { next, all }] of rim) {
    const [b, c] = next
    if (a > b || a > c || !rim.get(b)?.next.has(c)) continue
    const face = [all[0], rim.get(b).all[0], rim.get(c).all[0]]
    piece.indices = [...piece.indices, ...(facesOut(piece, face) ? face : face.toReversed())]
  }
}

function facesOut({ positions, normals }, face) {
  const [a, b, c] = face.map((i) => point(positions, i))
  const turn = cross(minus(b, a), minus(c, a))
  return turn.reduce((sum, value, k) => sum + value * normals[face[0] * 3 + k], 0) > 0
}

function sewPairs(piece, top, reach) {
  const rim = [...openEdges(piece, top)]
  const pairs = rim.flatMap(([a, p], i) =>
    rim.slice(i + 1).flatMap(([b, q]) => {
      const gap = Math.hypot(...p.at.map((v, k) => v - q.at[k]))
      return gap < reach && !p.next.has(b) ? [{ a, b, p, q, gap }] : []
    }),
  )
  const sewn = new Set()
  for (const { a, b, p, q } of pairs.sort((x, y) => x.gap - y.gap)) {
    if (sewn.has(a) || sewn.has(b)) continue
    sewn.add(a).add(b)
    const middle = p.at.map((v, k) => (v + q.at[k]) / 2)
    for (const i of [...p.all, ...q.all]) piece.positions.set(middle, i * 3)
  }
  return sewn.size
}

/** One normal per point: split at the hard edges, they tore the ink contour into loose shards. */
export function closeContour(piece) {
  const sums = new Map()
  const key = (i) => placeOf(piece.positions, i)
  const { positions: p, indices } = piece
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => point(p, indices[t + k]))
    // Weighted by area, slivers do not tilt the corner.
    const face = cross(minus(b, a), minus(c, a))
    for (const id of new Set([0, 1, 2].map((k) => key(indices[t + k]))))
      sums.set(
        id,
        (sums.get(id) ?? [0, 0, 0]).map((value, k) => value + face[k]),
      )
  }
  for (let i = 0; i < p.length / 3; i++) {
    const sum = sums.get(key(i))
    const length = sum ? Math.hypot(...sum) : 0
    if (length > 1e-12)
      piece.normals.set(
        sum.map((value) => value / length),
        i * 3,
      )
  }
  piece.save('normals')
}
