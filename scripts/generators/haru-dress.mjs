/** Blouse, collar, sash and ribbon worn under the cardigan. The Maid outfit retints the same blouse. */
import {
  curvedPanel,
  garmentBack,
  garmentFront,
  gatheredSleeve,
  scarfTail,
  standCollar,
  tailoredTorso,
  torsoSection,
} from './haru-garments.mjs'
import { bow, line } from './haru-outfit-shapes.mjs'
import { chainMix } from './haru-springs.mjs'

/** Blouse weights: hips to chest up the torso, and the shoulder seam follows the arm. */
export function torsoWeights(T) {
  return (p, i) => {
    const y = p.getY(i)
    const upper = T.MathUtils.smoothstep(y, 1.03, 1.22)
    const lower = 1 - T.MathUtils.smoothstep(y, 0.945, 1.07)
    const shoulder =
      T.MathUtils.smoothstep(Math.abs(p.getX(i)), 0.075, 0.125) *
      T.MathUtils.smoothstep(y, 1.2, 1.26) *
      (1 - T.MathUtils.smoothstep(y, 1.29, 1.33)) *
      0.95
    return [
      ['chest', upper * (1 - shoulder)],
      ['hips', lower * (1 - shoulder)],
      ['spine', Math.max(0, 1 - upper - lower) * (1 - shoulder)],
      [p.getX(i) > 0 ? 'leftUpperArm' : 'rightUpperArm', shoulder],
    ].map(([bone, w], _, all) => [bone, w / all.reduce((sum, [, v]) => sum + v, 0)])
  }
}

export function addDress({ T, add, m, springChain, bonePosition }) {
  add('Haru_Blouse', tailoredTorso(T), m.blouse, 'chest')
  maidSleeves({ T, add, m, bonePosition })
  collar({ T, add, m })
  sash({ T, add, m })
  ribbon({ T, add, m, springChain })
  placket({ T, add, m })
}

/** The everyday look wears the cardigan's sleeves; the gathered ones only show with an outfit. */
function maidSleeves({ T, add, m, bonePosition }) {
  for (const side of ['left', 'right']) {
    const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map((bone) => bonePosition(side + bone))
    const sleeve = gatheredSleeve(T, shoulder, elbow, wrist)
    add('Outfit_Maid_Sleeve', sleeve.geometry, m.sleeve, `${side}UpperArm`, (p, i) => {
      const lower = sleeve.lowerWeight(p, i)
      return [
        [`${side}UpperArm`, 1 - lower],
        [`${side}LowerArm`, lower],
      ]
    })
    const along = wrist.clone().sub(elbow).normalize()
    const cuff = new T.CylinderGeometry(0.0275, 0.0285, 0.03, 48, 2, true)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along))
      .translate(...wrist.clone().addScaledVector(along, -0.004).toArray())
    add('Outfit_Maid_Cuff', cuff, m.cream, `${side}LowerArm`)
  }
}

const rounded = (T, outline) =>
  new T.CatmullRomCurve3(
    outline.map(([x, y]) => new T.Vector3(x, y, 0)),
    true,
  )
    .getPoints(40)
    .slice(0, -1)
    .map(({ x, y }) => [x, y])

function collar({ T, add, m }) {
  add('Haru_StandCollar', standCollar(T), m.cream, 'neck')
  for (const side of [-1, 1]) {
    const petal = [
      [side * 0.004, 1.322],
      [side * 0.052, 1.326],
      [side * 0.076, 1.303],
      [side * 0.071, 1.281],
      [side * 0.05, 1.268],
      [side * 0.026, 1.272],
      [side * 0.01, 1.292],
    ]
    add('Haru_Collar', curvedPanel(T, rounded(T, petal), 0.009), m.cream, 'chest')
    line(T, add, 'Haru_CollarTrim', rounded(T, petal).slice(10, 34), garmentFront, 0.0012, m.ribbon, 0.0105)
  }
  const nape = [
    [-0.052, 1.326],
    [0.052, 1.326],
    [0.074, 1.3],
    [0.05, 1.272],
    [-0.05, 1.272],
    [-0.074, 1.3],
  ]
  add('Haru_Collar', curvedPanel(T, rounded(T, nape), 0.009, garmentBack), m.cream, 'chest')
}

/** Two lace frills down the front with pearl buttons between them, framed by the open cardigan. */
function placket({ T, add, m }) {
  const [top, bottom] = [1.262, 1.03]
  for (const side of [-1, 1]) {
    const frill = new T.PlaneGeometry(1, 1, 6, 120)
    const p = frill.attributes.position
    for (let i = 0; i < p.count; i++) {
      const across = p.getX(i) + 0.5
      const t = 0.5 - p.getY(i)
      const width = 0.017 * (0.75 + 0.25 * Math.abs(Math.sin(t * 34))) * (1 - 0.35 * t)
      const lift = 0.009 + Math.sin(t * 68) * 0.0024 * across + 0.004 * across
      p.setXYZ(i, ...garmentFront(side * (0.014 + across * width), top + (bottom - top) * t, lift))
    }
    const edge = Array.from({ length: 121 }, (_, row) => new T.Vector3().fromBufferAttribute(p, row * 7 + 6))
    const trim = new T.TubeGeometry(new T.CatmullRomCurve3(edge), 240, 0.0011, 6, false)
    add('Haru_PlacketTrim', trim, m.bow, 'chest')
    // Mirrored by its coordinates, so one side needs its winding turned back outward.
    if (side < 0) frill.index.array.reverse()
    frill.computeVertexNormals()
    add('Haru_PlacketFrill', frill, m.cream, 'chest')
  }
  for (const y of [1.1, 1.068, 1.036]) {
    const pearl = new T.SphereGeometry(0.0056, 16, 10).translate(...garmentFront(0, y, 0.0115))
    add('Haru_PlacketPearl', pearl, m.bow, 'chest')
  }
}

/** Soft cloth belt: wrinkles that wander around the waist. */
function sash({ T, add, m }) {
  const at = (angle, y, lift) => {
    const [width, front, back] = torsoSection(y)
    const wrinkle = Math.sin(y * 330 + Math.sin(angle * 3) * 1.8) * 0.0016
    const s = Math.sin(angle)
    return [Math.cos(angle) * (width + lift + wrinkle), y, s * ((s > 0 ? front : back) + lift + wrinkle)]
  }
  const geometry = new T.CylinderGeometry(1, 1, 1, 128, 28, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    p.setXYZ(i, ...at(angle, 0.968 + t * 0.056, 0.006 + Math.sin(t * Math.PI) * 0.003))
  }
  geometry.computeVertexNormals()
  add('Haru_Sash', geometry, m.ribbon, 'chest')
}

function ribbon({ T, add, m, springChain }) {
  const [, y, z] = garmentFront(0, 1.3, 0.019)
  // Tied to the collar like its tails: on the neck it came off them, or sank into the collar, as she moved.
  bow(T, add, 'Haru_RibbonBow', m.ribbon, 'chest', [0, y, z], 0.042)
  for (const side of [-1, 1]) {
    const length = side > 0 ? 0.21 : 0.185
    const stops = [0, 0.27, 0.52, 0.76, 1]
    const drape = stops.map((t) => garmentFront(side * (0.008 + 0.026 * t), 1.296 - length * t, 0.021 - 0.002 * t))
    const chain = springChain(`Haru_RibbonSpring${side > 0 ? 'L' : 'R'}`, 'chest', drape)
    add('Haru_RibbonTail', scarfTail(T, drape, 0.0095), m.ribbon, 'chest', (_, vertex) =>
      chainMix('chest', chain, stops, Math.floor(vertex / 17) / 64, 0.12),
    )
  }
}
