/** Trimmings that make the midi skirt sweet without shortening it: embroidery, hem ruffle, lace and bows. */
import { bow } from './haru-outfit-shapes.mjs'

const CLOTH = [164, 74, 80]
const CREAM = [255, 238, 214]
const ROSE = [240, 166, 160]
const GOLD = [236, 178, 92]
const LEAF = [206, 148, 122]
/** Hem circumference in metres: turns texture `u` into cloth distance, so flowers stay round. */
const GIRTH = 1.2

const hash = (i, j) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const blend = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t)
const inside = (distance) => Math.max(0, Math.min(1, 0.5 - distance / 0.0009))

/** Five-petal blossom of radius `r` centred on the origin, painted over `color`. */
function blossom(color, x, y, r, turn, petals) {
  const d = Math.hypot(x, y)
  if (d > r * 1.2) return color
  const edge = r * (0.68 + 0.32 * Math.abs(Math.cos((Math.atan2(y, x) + turn) * 2.5)))
  return blend(blend(color, petals, inside(d - edge)), GOLD, inside(d - r * 0.26))
}

/** Embroidered cloth: loose sprigs that thin out upward, and a vine of blossoms above the ruffle. */
export function embroidery(length) {
  const vine = length - 0.034
  return (u, v) => {
    const x = u * GIRTH
    const drop = (1 - v) * length
    const cell = GIRTH / 24
    const [i, j] = [Math.floor(x / cell), Math.floor(drop / cell)]
    let color = CLOTH
    if (drop > 0.12 && drop < vine - 0.03 && hash(i, j) < 0.2 + (drop / length) * 0.55) {
      const [cx, cy] = [(i + 0.3 + hash(j, i) * 0.4) * cell, (j + 0.3 + hash(i + 9, j) * 0.4) * cell]
      color = blossom(color, x - cx, drop - cy, 0.0055 + hash(j, i + 5) * 0.003, hash(i, j + 3) * 6, ROSE)
    }
    const wave = Math.sin((x / cell) * Math.PI) * 0.007
    color = blend(color, LEAF, inside(Math.abs(drop - vine - wave) - 0.0009))
    const near = (Math.floor(x / cell) + 0.5) * cell
    const side = Math.floor(x / cell) % 2 ? -1 : 1
    const leaf = Math.hypot((x - near - 0.016) * 0.55, drop - vine - side * 0.0005)
    color = blend(color, LEAF, inside(leaf - 0.0035))
    color = blossom(color, x - near, drop - vine - side * 0.007, 0.0125, near * 50, CREAM)
    return [...color, 255]
  }
}

/** A band hung from the skirt surface; `shape(angle, v)` returns [drop, lift]. */
function band(T, surface, around, rows, shape) {
  const geometry = new T.CylinderGeometry(1, 1, 1, around, rows, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    p.setXYZ(i, ...surface(angle, ...shape(angle, 0.5 - p.getY(i))))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Fine gathers under the seam that relax into uneven flutes at the hem. */
const gathers = (angle, v) =>
  Math.sin(angle * 44 + Math.sin(angle * 5) * 1.5) * 0.0026 * (1 - v * 0.4) +
  Math.sin(angle * 21 + Math.sin(angle * 4) * 1.2) * 0.0065 * v

export function trimSkirt({ T, add, m, skirtWeights, surface, seam, hem }) {
  const hang = (name, geometry, mat) => add(name, geometry, mat, 'hips', skirtWeights)
  const flounce = (angle, v) => 0.004 + 0.013 * v ** 0.7 + gathers(angle, v)
  hang(
    'Haru_SkirtRuffle',
    band(T, surface, 384, 20, (angle, v) => [seam + (hem - seam) * v, flounce(angle, v)]),
    m.ruffle,
  )
  const scallop = (angle) => 0.55 + 0.45 * Math.abs(Math.sin(angle * 30))
  hang(
    'Haru_SkirtLace',
    band(T, surface, 480, 4, (angle, v) => [
      hem - 0.006 + v * (0.006 + 0.016 * scallop(angle)),
      flounce(angle, 1) - 0.002,
    ]),
    m.cream,
  )
  hang(
    'Haru_SkirtLace',
    band(T, surface, 480, 4, (angle, v) => [seam - 0.007 + v * (0.007 + 0.011 * scallop(angle)), 0.0075 + v * 0.003]),
    m.cream,
  )
  for (const angle of [0.2, 0.62, 1.12].map((turn) => turn * Math.PI))
    seamBow({ T, add, m, skirtWeights, surface, seam, angle })
}

/** A bow sewn on one point of the cloth: every vertex takes that point's weights, so it never stretches. */
function seamBow({ T, add, m, skirtWeights, surface, seam, angle }) {
  const at = new T.Vector3(...surface(angle, seam, 0.014))
  const anchor = new T.BufferAttribute(new Float32Array(at.toArray()), 3)
  const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2 - angle)
  const sew = (name, geometry, mat) =>
    add(name, geometry.applyQuaternion(turn).translate(...at.toArray()), mat, 'hips', () => skirtWeights(anchor, 0))
  bow(T, sew, 'Haru_SkirtBow', m.bow, 'hips', [0, 0, 0], 0.034)
  for (const side of [-1, 1]) {
    const tail = new T.PlaneGeometry(0.011, 0.05, 4, 12)
    const p = tail.attributes.position
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i) / 0.05
      const notch = Math.max(0, t - 0.8) * Math.abs(p.getX(i)) * 6
      p.setXYZ(i, p.getX(i) * (0.7 + 0.5 * t) + side * 0.014 * t, -0.05 * t - notch, 0.002 + 0.004 * Math.sin(t * 5))
    }
    tail.computeVertexNormals()
    sew('Haru_SkirtBow', tail, m.bow)
  }
}
