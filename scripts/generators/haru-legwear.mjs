/**
 * Legwear as its own skin-weighted shells over the legs, so each look picks tights, knee socks or
 * thigh-highs. Painted into the body texture, one legwear was forced on every outfit, and a bare
 * band of skin between skirt and sock is what reads as anime.
 */
const OFFSET = 0.0016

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
      for (let k = 0; k < 3; k++) {
        normal.push(normals[v * 3 + k])
        position.push(positions[v * 3 + k] + normals[v * 3 + k] * OFFSET)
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

/** Triangles of `geometry` whose centroid sits below `top`. */
export function belowHeight(geometry, top) {
  const index = geometry.index.array
  const y = (v) => geometry.attributes.position.getY(v)
  const kept = []
  for (let i = 0; i < index.length; i += 3) {
    if ((y(index[i]) + y(index[i + 1]) + y(index[i + 2])) / 3 < top) kept.push(index[i], index[i + 1], index[i + 2])
  }
  return Uint32Array.from(kept)
}

/** Slice of one leg at height `y`: its axis and the points of the body around it. */
export function legSlice({ positions }, side, y) {
  const ring = []
  for (let v = 0; v < positions.length; v += 3) {
    const [x, py, z] = [positions[v], positions[v + 1], positions[v + 2]]
    if (Math.abs(py - y) > 0.006 || Math.sign(x) !== side || Math.abs(x) > 0.2) continue
    ring.push([x, z])
  }
  const mean = (axis) => ring.reduce((sum, point) => sum + point[axis], 0) / ring.length
  return { center: [mean(0), y, mean(1)], ring }
}

/** How far the leg reaches from its axis toward `angle`: the calf bulges back, so an average clips. */
export function legReach({ center: [cx, , cz], ring }, angle) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  return ring.reduce((far, [x, z]) => Math.max(far, (x - cx) * c + (z - cz) * s), 0)
}

/** Ring of points around a leg at the shell's top edge: the sock cuff that hides the cut. */
export function cuffRing(slice, lift = 0.003) {
  const [cx, y, cz] = slice.center
  return Array.from({ length: 33 }, (_, i) => {
    const angle = (i / 32) * Math.PI * 2
    const r = legReach(slice, angle) + lift
    return [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
  })
}
