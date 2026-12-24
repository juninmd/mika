/** Everyday outfit: ivory blouse with gathered sleeves, laced corset, tartan skirt and ribbon. */
import {
  corset,
  corsetPoint,
  curvedPanel,
  garmentBack,
  garmentFront,
  gatheredSleeve,
  scarfTail,
  skirtPoint,
  standCollar,
  tailoredTorso,
} from './haru-garments.mjs'
import { bow, flaredSkirt, line, line3, petticoat } from './haru-outfit-shapes.mjs'

const SKIRT = { length: 0.355, flare: 0.04, pleats: 24, depth: 0.016 }

/** Blouse weights: hips to chest up the torso, and the shoulder seam follows the arm. */
export function torsoWeights(T) {
  return (p, i) => {
    const y = p.getY(i)
    const upper = T.MathUtils.smoothstep(y, 1.02, 1.22)
    const lower = 1 - T.MathUtils.smoothstep(y, 0.91, 1.06)
    const shoulder =
      T.MathUtils.smoothstep(Math.abs(p.getX(i)), 0.075, 0.125) *
      T.MathUtils.smoothstep(y, 1.2, 1.26) *
      (1 - T.MathUtils.smoothstep(y, 1.29, 1.33)) *
      0.95
    return [
      ['chest', upper * (1 - shoulder)],
      ['hips', lower * (1 - shoulder)],
      ['spine', (1 - upper - lower) * (1 - shoulder)],
      [p.getX(i) > 0 ? 'leftUpperArm' : 'rightUpperArm', shoulder],
    ]
  }
}

/**
 * Eight spring chains around an open skirt. The cloth over the thighs also follows the legs, so a
 * seated pose lifts it; neighbouring chains blend, otherwise the hem breaks into eight flat panels.
 */
export function rigSkirt(T, springChain) {
  const SECTORS = 8
  const chains = Array.from({ length: SECTORS }, (_, i) =>
    springChain(
      `Haru_SkirtSpring${i}`,
      'hips',
      [0.12, 0.23, 0.35].map((drop) => skirtPoint((i * 2 * Math.PI) / SECTORS, drop)),
      4.2,
    ),
  )
  return (p, i) => {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const drop = skirtPoint(0, 0)[1] - y
    const loose = T.MathUtils.smoothstep(drop, 0.06, 0.17)
    if (loose === 0) return [['hips', 1]]
    const turn = ((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * SECTORS
    const sector = Math.floor(turn) % SECTORS
    const next = turn - Math.floor(turn)
    const joint = drop > 0.23 ? 1 : 0
    const left = T.MathUtils.smoothstep(x, -0.05, 0.05)
    // Cloth rests on each thigh and hangs between them, so a seated lap stays covered.
    const lap = T.MathUtils.lerp(0.45, 0.9, T.MathUtils.smoothstep(Math.abs(x), 0.015, 0.075))
    const leg = loose * T.MathUtils.lerp(0.4, lap, T.MathUtils.smoothstep(z, -0.08, 0.08))
    const spring = loose - leg
    return strongest([
      ['hips', 1 - loose],
      ['leftUpperLeg', leg * left],
      ['rightUpperLeg', leg * (1 - left)],
      [chains[sector][joint], spring * (1 - next)],
      [chains[(sector + 1) % SECTORS][joint], spring * next],
    ])
  }
}

/** A vertex holds four influences: a fifth would spill into the next vertex. */
function strongest(influences) {
  const kept = influences
    .filter(([, weight]) => weight > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 4)
  const total = kept.reduce((sum, [, weight]) => sum + weight, 0)
  return kept.map(([joint, weight]) => [joint, weight / total])
}

export function addDress({ T, add, m, springChain, skirtWeights, bonePosition }) {
  add('Haru_Blouse', tailoredTorso(T), m.blouse, 'chest')
  sleeves({ T, add, m, bonePosition })
  collar({ T, add, m })
  laces({ T, add, m })
  add('Haru_Skirt', flaredSkirt(T, SKIRT), m.tartan, 'hips', skirtWeights)
  add('Haru_Petticoat', petticoat(T, SKIRT, 0.02), m.cream, 'hips', skirtWeights)
  ribbon({ T, add, m, springChain })
}

function sleeves({ T, add, m, bonePosition }) {
  for (const side of ['left', 'right']) {
    const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map((bone) => bonePosition(side + bone))
    const sleeve = gatheredSleeve(T, shoulder, elbow, wrist)
    add(`Haru_${side}Sleeve`, sleeve.geometry, m.sleeve, `${side}UpperArm`, (p, i) => {
      const lower = sleeve.lowerWeight(p, i)
      return [
        [`${side}UpperArm`, 1 - lower],
        [`${side}LowerArm`, lower],
      ]
    })
    const along = wrist.clone().sub(elbow).normalize()
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along)
    const ring = (geometry, offset) =>
      geometry.applyQuaternion(turn).translate(...wrist.clone().addScaledVector(along, offset).toArray())
    add(
      'Haru_Cuff',
      ring(new T.CylinderGeometry(0.0275, 0.0285, 0.03, 48, 2, true), -0.004),
      m.cream,
      `${side}LowerArm`,
    )
    const band = new T.TorusGeometry(0.029, 0.0024, 10, 64).rotateX(Math.PI / 2)
    add('Haru_CuffRibbon', ring(band, -0.017), m.ribbon, `${side}LowerArm`)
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
    line(T, add, 'Haru_CollarTrim', rounded(T, petal).slice(10, 34), garmentFront, 0.0011, m.gold, 0.0105)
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
  line(T, add, 'Haru_CollarTrim', rounded(T, nape).slice(12, 34), garmentBack, 0.0011, m.gold, 0.0105)
  add(
    'Haru_Placket',
    curvedPanel(
      T,
      [
        [-0.011, 1.3],
        [0.011, 1.3],
        [0.009, 1.125],
        [-0.009, 1.125],
      ],
      0.0065,
    ),
    m.cream,
    'chest',
  )
  for (const y of [1.235, 1.195, 1.155]) {
    const button = new T.SphereGeometry(0.0046, 20, 10).scale(1, 1, 0.45)
    add('Haru_Button', button.translate(...garmentFront(0, y, 0.0085)), m.gold, 'chest')
  }
}

function laces({ T, add, m }) {
  add('Haru_Corset', corset(T), m.corset, 'chest')
  for (const t of [0, 1]) {
    const edge = Array.from({ length: 161 }, (_, i) => corsetPoint((i / 160) * 2 * Math.PI, t, 0.0068))
    line3(T, add, 'Haru_CorsetTrim', edge, 0.0022, m.gold, 'chest', 320)
  }
  const at = (x, t) => {
    const angle = Math.PI / 2 - x
    return corsetPoint(angle, t, 0.0085)
  }
  for (const side of [-1, 1]) {
    // Boning: the vertical seams that make the piece read as a corset and not as a belt.
    for (const x of [0.2, 0.75, 1.3]) {
      const bone = Array.from({ length: 12 }, (_, i) =>
        corsetPoint(Math.PI / 2 - side * x, 0.03 + (i / 11) * 0.94, 0.007),
      )
      line3(T, add, 'Haru_CorsetBone', bone, 0.0011, m.seam, 'chest', 32)
    }
    for (let row = 0; row < 5; row++) {
      const [low, high] = [0.12 + row * 0.155, 0.12 + (row + 1) * 0.155]
      const cross = [at(side * 0.15, low), at(0, (low + high) / 2), at(-side * 0.15, high)]
      line3(T, add, 'Haru_CorsetLace', cross, 0.0014, m.gold, 'chest', 24)
    }
  }
}

function ribbon({ T, add, m, springChain }) {
  const [, y, z] = garmentFront(0, 1.302, 0.021)
  bow(T, add, 'Haru_RibbonBow', m.ribbon, 'neck', [0, y, z], 0.05)
  const [, waistY, waistZ] = corsetPoint(-Math.PI / 2, 0.5, 0.014)
  bow(T, add, 'Haru_RibbonWaist', m.ribbon, 'spine', [0, waistY, waistZ], 0.085)
  for (const side of [-1, 1]) {
    const drape = [
      [side * 0.006, 1.298, z],
      garmentFront(side * 0.018, 1.255, 0.017),
      garmentFront(side * 0.027, 1.21, 0.015),
      garmentFront(side * 0.034, 1.165, 0.017),
    ]
    const bones = springChain('Haru_RibbonSpring', 'chest', [drape[0], drape[2], drape[3]], 3.5)
    add('Haru_RibbonTail', scarfTail(T, drape, 0.0115), m.ribbon, 'chest', (_, vertex) => {
      const weight = T.MathUtils.smoothstep(Math.floor(vertex / 17) / 64, 0.15, 0.8)
      return [
        [bones[0], 1 - weight],
        [bones[1], weight],
      ]
    })
  }
}
