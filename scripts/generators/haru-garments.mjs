/** Seções de alfaiataria: largura, profundidade frontal e dorsal variam independentemente. */
const TORSO_SECTIONS = [
  [0.89, 0.108, 0.076, 0.082],
  [0.945, 0.098, 0.072, 0.078],
  [1, 0.089, 0.069, 0.066],
  [1.055, 0.083, 0.069, 0.057],
  [1.115, 0.095, 0.09, 0.057],
  [1.18, 0.115, 0.127, 0.065],
  [1.23, 0.119, 0.116, 0.067],
  [1.275, 0.112, 0.082, 0.062],
  [1.305, 0.087, 0.062, 0.056],
  [1.345, 0.052, 0.045, 0.045],
]
const SKIRT_SECTIONS = [
  [0.6, 0.222, 0.188, 0.202],
  [0.7, 0.203, 0.168, 0.186],
  [0.78, 0.185, 0.148, 0.168],
  [0.855, 0.161, 0.122, 0.146],
  [0.9, 0.137, 0.101, 0.122],
  [0.945, 0.11, 0.08, 0.09],
  [0.985, 0.091, 0.07, 0.066],
]
/** Vertical span of the blouse cylinder; the hem hides under the waist of whatever skirt is worn. */
export const BLOUSE = { hem: 0.94, height: 0.405 }
export const SKIRT_WAIST = SKIRT_SECTIONS.at(-1)[0]

export function torsoSection(y) {
  return sectionAt(TORSO_SECTIONS, y)
}

function sectionAt(sections, y) {
  const index = sections.findIndex((section) => section[0] >= y)
  if (index === 0) return sections[0].slice(1)
  if (index === -1) return sections.at(-1).slice(1)
  const a = sections[index - 1],
    b = sections[index]
  const t = (y - a[0]) / (b[0] - a[0])
  const span = b[0] - a[0]
  // Hermite monotônico: tangentes contínuas, sem degraus entre cintura e quadril.
  return a.slice(1).map((value, i) => {
    const start = sectionSlope(sections, index - 1, i + 1) * span
    const end = sectionSlope(sections, index, i + 1) * span
    return (
      (2 * t ** 3 - 3 * t ** 2 + 1) * value +
      (t ** 3 - 2 * t ** 2 + t) * start +
      (-2 * t ** 3 + 3 * t ** 2) * b[i + 1] +
      (t ** 3 - t ** 2) * end
    )
  })
}

function sectionSlope(sections, index, axis) {
  const current = sections[index]
  const previous = sections[Math.max(0, index - 1)]
  const next = sections[Math.min(sections.length - 1, index + 1)]
  const before = current[0] - previous[0]
  const after = next[0] - current[0]
  if (before === 0) return (next[axis] - current[axis]) / after
  if (after === 0) return (current[axis] - previous[axis]) / before
  const left = (current[axis] - previous[axis]) / before
  const right = (next[axis] - current[axis]) / after
  if (left * right <= 0) return 0
  const w1 = 2 * after + before,
    w2 = after + 2 * before
  return (w1 + w2) / (w1 / left + w2 / right)
}

export function garmentFront(x, y, offset = 0.004) {
  const [width, depth] = torsoSection(y)
  return [x, y, depth * Math.sqrt(Math.max(0, 1 - (x / width) ** 2)) + frontTailoring(x, y) + offset]
}

export function garmentBack(x, y, offset = 0.004) {
  const [width, , back] = torsoSection(y)
  return [x, y, -back * Math.sqrt(Math.max(0, 1 - (x / width) ** 2)) - offset]
}

function frontTailoring(x, y) {
  const bust = Math.exp(-(((y - 1.183) / 0.047) ** 2))
  const separation = -0.007 * Math.exp(-((x / 0.026) ** 2)) * bust
  const waist = Math.exp(-(((y - 1.068) / 0.052) ** 2))
  const folds = Math.sin((y - Math.abs(x) * 0.32) * 155) * 0.0018 * waist
  return separation + folds
}

/** Subdivide as lapelas para acompanharem o volume do tronco sem atravessar o blazer. */
export function curvedPanel(T, points, offset = 0.009, surface = garmentFront) {
  const vertices = []
  const divisions = 16
  const triangles = T.ShapeUtils.triangulateShape(
    points.map(([x, y]) => new T.Vector2(x, y)),
    [],
  )
  for (const indices of triangles) {
    // Seen from behind the winding reverses; without the swap the back panel shows only its outline hull.
    const ordered = surface === garmentFront ? indices : [indices[0], indices[2], indices[1]]
    const [a, b, c] = ordered.map((index) => points[index])
    const point = (u, v) =>
      surface(
        a[0] + ((b[0] - a[0]) * u) / divisions + ((c[0] - a[0]) * v) / divisions,
        a[1] + ((b[1] - a[1]) * u) / divisions + ((c[1] - a[1]) * v) / divisions,
        offset,
      )
    for (let u = 0; u < divisions; u++) {
      for (let v = 0; v < divisions - u; v++) {
        vertices.push(...point(u, v), ...point(u + 1, v), ...point(u, v + 1))
        if (u + v < divisions - 1) vertices.push(...point(u + 1, v), ...point(u + 1, v + 1), ...point(u, v + 1))
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  const normals = []
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i],
      y = vertices[i + 1]
    const origin = new T.Vector3(...surface(x, y, offset))
    const dx = new T.Vector3(...surface(x + 0.0001, y, offset)).sub(origin)
    const dy = new T.Vector3(...surface(x, y + 0.0001, offset)).sub(origin)
    // The back surface faces -Z: flip so its normals still point out of the body.
    const normal = dx.cross(dy).normalize()
    normals.push(...(surface === garmentFront ? normal : normal.negate()).toArray())
  }
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  return geometry
}

export function tailoredTorso(T) {
  const geometry = new T.CylinderGeometry(1, 1, BLOUSE.height, 128, 96, true).translate(
    0,
    BLOUSE.hem + BLOUSE.height / 2,
    0,
  )
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      x = p.getX(i),
      z = p.getZ(i)
    const [width, front, back] = torsoSection(y)
    const seam = Math.sin(Math.atan2(z, x) * 6) * 0.0008
    p.setXYZ(i, x * width, y, z * (z > 0 ? front : back) + seam + (z > 0 ? frontTailoring(x * width, y) * z : 0))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Point of the open skirt silhouette at `angle`, `drop` metres below the waist. */
export function skirtPoint(angle, drop) {
  const y = SKIRT_WAIST - drop
  const [width, front, back] = sectionAt(SKIRT_SECTIONS, y)
  const z = Math.sin(angle)
  return [Math.cos(angle) * width, y, z * (z > 0 ? front : back)]
}

/** Shaped waist cincher over the blouse: rises to a point under the bust and dips at the front hem. */
export function corset(T, offset = 0.0065) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 128, 40, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    p.setXYZ(i, ...corsetPoint(angle, p.getY(i) + 0.5, offset))
  }
  geometry.computeVertexNormals()
  return geometry
}

export function corsetPoint(angle, t, offset) {
  const front = Math.max(0, Math.sin(angle)) ** 10
  const y = 0.962 - front * 0.024 + t * (0.128 + front * 0.044)
  const z = Math.sin(angle)
  // Over the blouse above the waist and over the skirt's waistband below it, whichever is wider.
  const [width, depth, back] = torsoSection(y).map((size, i) =>
    y < SKIRT_WAIST ? Math.max(size, sectionAt(SKIRT_SECTIONS, y)[i]) : size,
  )
  return [Math.cos(angle) * (width + offset), y, z * ((z > 0 ? depth : back) + offset)]
}

export function standCollar(T) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 96, 8, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5
    const z = p.getZ(i)
    p.setXYZ(i, p.getX(i) * (0.056 - t * 0.004), 1.322 + t * 0.026 - Math.max(z, 0) * 0.008, z * (0.053 - t * 0.004))
  }
  geometry.computeVertexNormals()
  return geometry
}

export function scarfTail(T, points, width) {
  const curve = new T.CatmullRomCurve3(points.map((point) => new T.Vector3(...point)))
  const geometry = new T.PlaneGeometry(1, 1, 16, 64)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const t = 0.5 - positions.getY(i),
      across = positions.getX(i) * 2
    const tangent = curve.getTangentAt(t).normalize()
    const lateral = new T.Vector3(-tangent.y, tangent.x, 0).normalize()
    const taper = 0.7 + Math.sin(t * Math.PI) * 0.3 - T.MathUtils.smoothstep(t, 0.8, 1) * 0.2
    const point = curve.getPointAt(t).addScaledVector(lateral, across * width * taper)
    point.z += Math.sin(across * Math.PI + t * 5) * 0.004 * Math.sin(t * Math.PI)
    point.y += across * across * T.MathUtils.smoothstep(t, 0.88, 1) * 0.008
    positions.setXYZ(i, ...point.toArray())
  }
  geometry.computeVertexNormals()
  return geometry
}

// Sleeve radius along the arm: puffed cap, slim upper arm, bishop forearm gathered into the cuff.
const SLEEVE_PROFILE = [
  [0, 0.012],
  [0.07, 0.044],
  [0.17, 0.054],
  [0.3, 0.043],
  [0.45, 0.035],
  [0.62, 0.037],
  [0.8, 0.047],
  [0.89, 0.042],
  [0.945, 0.028],
  [1, 0.0235],
]

export function gatheredSleeve(T, shoulder, elbow, wrist) {
  const [rings, around] = [96, 64]
  const upper = elbow.clone().sub(shoulder)
  const start = shoulder.clone().addScaledVector(upper.clone().normalize(), -0.04)
  const curve = new T.CatmullRomCurve3([
    start,
    shoulder.clone().lerp(elbow, 0.5),
    elbow,
    elbow.clone().lerp(wrist, 0.5),
    wrist,
  ])
  const geometry = new T.TubeGeometry(curve, rings, 1, around, false)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const t = Math.floor(i / (around + 1)) / rings
    const angle = ((i % (around + 1)) / around) * Math.PI * 2
    const center = curve.getPointAt(t)
    const [radius] = sectionAt(SLEEVE_PROFILE, t)
    // Gathers fade away from the two seams that pinch the cloth: the armhole and the cuff.
    const pinch = Math.exp(-(((t - 0.09) / 0.07) ** 2)) + Math.exp(-(((t - 0.9) / 0.07) ** 2))
    const gather = Math.sin(angle * 11 + Math.sin(angle * 3) * 1.2) * 0.0019 * pinch
    const point = new T.Vector3().fromBufferAttribute(positions, i)
    point
      .sub(center)
      .multiplyScalar(radius + gather)
      .add(center)
    // Loose cloth hangs: the bishop forearm sags under the arm instead of ballooning evenly.
    point.y -= Math.exp(-(((t - 0.78) / 0.1) ** 2)) * 0.007
    positions.setXYZ(i, ...point.toArray())
  }
  geometry.computeVertexNormals()
  const axis = wrist.clone().sub(shoulder).normalize()
  const elbowDistance = elbow.clone().sub(shoulder).dot(axis)
  return {
    geometry,
    lowerWeight(positions, i) {
      const distance = new T.Vector3().fromBufferAttribute(positions, i).sub(shoulder).dot(axis)
      return T.MathUtils.smoothstep(distance, elbowDistance - 0.055, elbowDistance + 0.055)
    },
  }
}
