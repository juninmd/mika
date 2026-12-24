/** Tights as their own skin-weighted shell over the legs, so every look can tint them. */
const OFFSET = 0.0016
/** Height over which the open top draws in, so a bent knee stays under the skirt. */
const TAPER = 0.07
const TAPER_DEPTH = 0.02

/** Body leg triangles below `top`, pushed out along the normal, with the body's own skin weights. */
export function legShell(T, body, top) {
  const { positions, normals, joints, weights, indices } = body
  const remap = new Map()
  const position = []
  const normal = []
  const mix = []
  const index = []
  const vertex = (v) => {
    if (!remap.has(v)) {
      remap.set(v, position.length / 3)
      const inward = Math.max(0, 1 - (top - positions[v * 3 + 1]) / TAPER) * TAPER_DEPTH
      for (let k = 0; k < 3; k++) {
        normal.push(normals[v * 3 + k])
        position.push(positions[v * 3 + k] + normals[v * 3 + k] * (OFFSET - inward))
      }
      mix.push([0, 1, 2, 3].map((k) => [joints[v * 4 + k], weights[v * 4 + k]]).filter(([, w]) => w > 0))
    }
    return remap.get(v)
  }
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]]
    const ys = tri.map((v) => positions[v * 3 + 1])
    const xs = tri.map((v) => Math.abs(positions[v * 3]))
    if ((ys[0] + ys[1] + ys[2]) / 3 > top || Math.max(...xs) > 0.2) continue
    index.push(...tri.map(vertex))
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  geometry.setIndex(index)
  return { geometry, mix }
}
