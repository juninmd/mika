/** Long knit cardigan, worn open: it falls past the hip and rides on the skirt's own chains. */
import { gatheredSleeve, SKIRT_WAIST, torsoSection } from './haru-garments.mjs'
import { line3 } from './haru-outfit-shapes.mjs'
import { drapePoint } from './haru-skirt.mjs'
import { smooth } from './haru-warp.mjs'

const [TOP, HEM] = [1.322, 0.72]
const FRONT = Math.PI / 2

// Radius along the arm: dropped shoulder, wide forearm, bunched above a ribbed cuff at the wrist.
const SLEEVE = [
  [0, 0.016],
  [0.07, 0.047],
  [0.17, 0.053],
  [0.32, 0.045],
  [0.5, 0.041],
  [0.68, 0.044],
  [0.82, 0.048],
  [0.91, 0.043],
  [0.955, 0.034],
  [1, 0.0325],
]

/** Half-angle left open at the front, asymmetric because one side always slips further. */
function opening(y, side) {
  const collar = 0.3 * smooth(y, 1.1, 1.3)
  const fall = 0.42 * smooth(1.05 - y, 0, 0.24)
  return 0.4 + collar + fall + (side > 0 ? 0.08 : 0)
}

/** How far the knit stands off the blouse. */
const looseness = (y) => 0.0175 + 0.0105 * smooth(TOP - y, 0, 0.26)

/** `u` runs from the left front edge around the back to the right one; `y` is the height. */
function cardiganPoint(u, y, lift = 0) {
  const start = FRONT - opening(y, 1)
  const end = FRONT + opening(y, -1) - 2 * Math.PI
  const angle = start + (end - start) * u
  const loose = looseness(y)
  const [width, front, back] = torsoSection(Math.max(y, 0.94))
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  // Loose knit bridges the hollow of the back and the waist instead of tracing them.
  const slack = Math.exp(-(((y - 1.05) / 0.12) ** 2)) * 0.01
  const torso = [c * (width + loose + slack), y, s * ((s > 0 ? front : back) + loose + slack)]
  const over = drapePoint(angle, SKIRT_WAIST - y, 0.027)
  const k = smooth(SKIRT_WAIST + 0.03 - y, 0, 0.075)
  const wave = Math.sin(angle * 7 + y * 9) * 0.004 * smooth(1.12 - y, 0, 0.2) + lift
  const radius = Math.hypot(torso[0], torso[2])
  const out = 1 + wave / radius
  return [(torso[0] + (over[0] - torso[0]) * k) * out, y, (torso[2] + (over[2] - torso[2]) * k) * out]
}

function patch(T, [u0, u1], [top, bottom], [across, down], lift = () => 0) {
  const geometry = new T.PlaneGeometry(1, 1, across, down)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = u0 + (u1 - u0) * (p.getX(i) + 0.5)
    const y = top + (bottom - top) * (0.5 - p.getY(i))
    p.setXYZ(i, ...cardiganPoint(u, y, lift(u, y)))
  }
  geometry.computeVertexNormals()
  return geometry
}

const scaleUv = (geometry, x, y) => {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y)
  return geometry
}
/** A tube's `u` runs along the arm; knit columns must too, or the sleeve reads as a corrugated hose. */
const alongArm = (geometry, columns, rows) => {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * columns, uv.getX(i) * rows)
  return geometry
}

export function addCardigan({ T, add, m, torsoMix, skirtWeights, bonePosition }) {
  // The knit follows the arm by as much as the blouse right under it: by its own wider x it followed more,
  // and the blouse came out through the front of the shoulder.
  const under = (p) => ({
    getX: (i) => {
      const [width] = torsoSection(p.getY(i))
      return (p.getX(i) * width) / (width + looseness(p.getY(i)))
    },
    getY: (i) => p.getY(i),
  })
  const weights = (p, i) => (p.getY(i) < 0.95 ? skirtWeights(p, i) : torsoMix(under(p), i))
  const knit = (name, geometry, mat = m.knit) => add(name, geometry, mat, 'chest', weights)
  knit('Haru_Cardigan', scaleUv(patch(T, [0, 1], [TOP, HEM + 0.028], [192, 96]), 5, 4))
  knit(
    'Haru_CardiganRib',
    scaleUv(
      patch(T, [0, 1], [HEM + 0.032, HEM - 0.004], [192, 10], () => -0.0025),
      3,
      0.3,
    ),
    m.rib,
  )
  for (const u of [0, 1]) {
    const edge = Array.from({ length: 60 }, (_, i) => cardiganPoint(u, TOP - ((TOP - HEM) * i) / 59, 0.002))
    line3(T, add, 'Haru_CardiganRib', edge, 0.0072, m.rib, 'chest', 160, weights)
  }
  const nape = Array.from({ length: 60 }, (_, i) => cardiganPoint(i / 59, TOP, 0.001))
  line3(T, add, 'Haru_CardiganRib', nape, 0.0075, m.rib, 'chest', 160, weights)
  for (const y of [1.08, 1.0, 0.92, 0.84]) {
    const [x, , z] = cardiganPoint(0, y, 0.0085)
    const button = new T.SphereGeometry(0.0075, 20, 12).scale(1, 1, 0.55).translate(x, y, z)
    add('Haru_CardiganButton', button, m.button, 'chest', weights)
  }
  for (const span of [
    [0.05, 0.15],
    [0.95, 0.85],
  ]) {
    const [from, to] = span[0] < span[1] ? span : [span[1], span[0]]
    knit(
      'Haru_CardiganPocket',
      patch(T, [from, to], [0.88, 0.79], [24, 20], () => 0.005),
      m.rib,
    )
  }
  sprigs({ T, add, m, weights })
  sleeves({ T, add, m, bonePosition })
}

/** Small felt blossoms sewn above each pocket. */
function sprigs({ T, add, m, weights }) {
  for (const [u, y, size] of [
    [0.085, 0.905, 0.0105],
    [0.12, 0.92, 0.0075],
    [0.915, 0.905, 0.0105],
    [0.88, 0.92, 0.0075],
  ]) {
    const at = new T.Vector3(...cardiganPoint(u, y, 0.0115))
    const out = new T.Vector3(...cardiganPoint(u, y, 0.03)).sub(at).normalize()
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), out)
    const sew = (geometry, mat) =>
      add('Haru_CardiganSprig', geometry.applyQuaternion(turn).translate(...at), mat, 'chest', weights)
    for (let k = 0; k < 5; k++) {
      const turnAt = (k / 5) * Math.PI * 2
      const petal = new T.SphereGeometry(size * 0.55, 14, 8).scale(1, 1, 0.35)
      sew(petal.translate(Math.cos(turnAt) * size * 0.7, Math.sin(turnAt) * size * 0.7, 0), m.bow)
    }
    sew(new T.SphereGeometry(size * 0.35, 12, 8).scale(1, 1, 0.6).translate(0, 0, size * 0.2), m.pearl)
  }
}

function sleeves({ T, add, m, bonePosition }) {
  for (const side of ['left', 'right']) {
    const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map((bone) => bonePosition(side + bone))
    const along = wrist.clone().sub(elbow).normalize()
    const end = wrist.clone().addScaledVector(along, 0.008)
    const sleeve = gatheredSleeve(T, shoulder, elbow, end, SLEEVE, slouch)
    const mix = (p, i) => {
      const lower = sleeve.lowerWeight(p, i)
      return [
        [`${side}UpperArm`, 1 - lower],
        [`${side}LowerArm`, lower],
      ]
    }
    add('Haru_CardiganSleeve', alongArm(sleeve.geometry, 2, 3), m.knit, `${side}UpperArm`, mix)
    const cuff = new T.CylinderGeometry(0.034, 0.033, 0.034, 64, 4, true)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along))
      .translate(...end.clone().addScaledVector(along, -0.012).toArray())
    add('Haru_CardiganRib', scaleUv(cuff, 1.2, 0.3), m.rib, `${side}LowerArm`)
  }
}

/** Extra sleeve length stacks into slanted folds over the forearm. */
const slouch = (t, angle) =>
  Math.sin(t * 74 + Math.sin(angle + 0.6) * 2.1 + Math.sin(angle * 3) * 0.6) *
    0.0036 *
    smooth(t, 0.66, 0.84) *
    (1 - smooth(t, 0.91, 0.95)) +
  Math.sin(t * 52 + Math.sin(angle) * 2.2) * 0.0026 * Math.exp(-(((t - 0.47) / 0.06) ** 2))
