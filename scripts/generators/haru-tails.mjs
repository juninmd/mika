/** Loose wavy low twin tails, and the chains that let the fringe and side locks move on the head. */
import { chainMix, strongest } from './haru-springs.mjs'
import { smooth } from './haru-warp.mjs'

const TIE = [0.096, 1.408, -0.106]
// Down the tail, from the tie: it leaves the head outward and then falls behind the shoulder.
const TAIL = [
  [0.096, 1.408, -0.106],
  [0.142, 1.345, -0.112],
  [0.156, 1.265, -0.104],
  [0.158, 1.18, -0.094],
  [0.15, 1.095, -0.082],
]
const LOCK_STOPS = [1.45, 1.39, 1.335, 1.268]
const FRINGE_STOPS = [1.53, 1.488, 1.446]
const FRINGE_X = [-0.045, 0, 0.045]

/** Chains for the strands that already exist on the base: three across the fringe, one per side lock. */
export function rigHair(springChain) {
  return {
    fringe: FRINGE_X.map((x, i) =>
      springChain(
        `Haru_FringeSpring${i}`,
        'head',
        FRINGE_STOPS.map((y) => [x, y, 0.062 + (1.53 - y) * 0.42]),
        true,
      ),
    ),
    locks: [-1, 1].map((side) =>
      springChain(
        `Haru_LockSpring${side > 0 ? 'L' : 'R'}`,
        'head',
        LOCK_STOPS.map((y) => [side * 0.088, y, 0.035]),
        true,
      ),
    ),
  }
}

const down = (stops) => stops.map((y) => stops[0] - y)

/** Weights of an original strand vertex; the scalp and the pinned back stay with the head. */
export function hairMix(chains, [x, y, z]) {
  const front = smooth(z, 0.02, 0.055)
  const lock = smooth(Math.abs(x), 0.062, 0.078) * smooth(z, -0.03, 0.0)
  if (lock > 0.5) {
    return chainMix('head', chains.locks[x > 0 ? 1 : 0], down(LOCK_STOPS), LOCK_STOPS[0] - y, 0.028)
  }
  const at = FRINGE_STOPS[0] - y
  if (front === 0 || at < -0.02) return [['head', 1]]
  const across = Math.max(0, Math.min(1.999, (x - FRINGE_X[0]) / (FRINGE_X[1] - FRINGE_X[0])))
  const [i, share] = [Math.floor(across), across - Math.floor(across)]
  const mix = (index, weight) =>
    chainMix('head', chains.fringe[index], down(FRINGE_STOPS), at, 0.02).map(([bone, w]) => [bone, w * weight])
  const all = [...mix(i, (1 - share) * front), ...mix(i + 1, share * front)]
  const head = 1 - front + all.filter(([bone]) => bone === 'head').reduce((sum, [, w]) => sum + w, 0)
  return strongest([['head', head], ...all.filter(([bone]) => bone !== 'head')])
}

/** One tapered lock along `path`, waving wider toward the tip, with a leaf-shaped cross-section. */
function wavyLock(T, path, { width, thick, wave, turns, phase, facing }) {
  const [rings, around] = [96, 14]
  const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
  const out = new T.Vector3(...facing).normalize()
  const positions = []
  const uvs = []
  const index = []
  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    const along = curve.getTangentAt(t)
    const side = new T.Vector3().crossVectors(along, out).normalize()
    const normal = new T.Vector3().crossVectors(side, along).normalize()
    const swing = t * turns * Math.PI * 2 + phase
    const grow = wave * smooth(t, 0.05, 0.75)
    const center = curve
      .getPointAt(t)
      .addScaledVector(side, Math.sin(swing) * grow)
      .addScaledVector(normal, Math.cos(swing) * grow * 0.7)
    const body = (0.42 + 0.58 * smooth(t, 0, 0.28)) * (1 - smooth(t, 0.55, 1.02) * 0.97)
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2
      const p = center
        .clone()
        .addScaledVector(side, Math.cos(a) * width * body)
        .addScaledVector(normal, Math.sin(a) * thick * body)
      positions.push(p.x, p.y, p.z)
      uvs.push(0.1 + (j / around) * 0.35, 0.25 + t * 0.7)
      if (i < rings && j < around) {
        const k = i * (around + 1) + j
        index.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// Offsets across the tail (out, back), length share and look of each lock; the outer ones flick out.
const LOCKS = [
  { out: 0, back: 0, reach: 1, width: 0.03, wave: 0.013, phase: 0.3 },
  { out: 0.017, back: 0.012, reach: 0.93, width: 0.024, wave: 0.016, phase: 1.7 },
  { out: -0.016, back: 0.012, reach: 0.96, width: 0.024, wave: 0.014, phase: 3.1 },
  { out: 0.014, back: -0.015, reach: 0.84, width: 0.022, wave: 0.017, phase: 4.4 },
  { out: -0.014, back: -0.016, reach: 0.88, width: 0.022, wave: 0.015, phase: 5.5 },
  { out: 0.028, back: -0.002, reach: 0.7, width: 0.015, wave: 0.019, phase: 2.4 },
  { out: -0.026, back: 0, reach: 0.62, width: 0.014, wave: 0.017, phase: 0.9 },
]

export function addTails({ T, add, hair, ribbon, springChain }) {
  const stops = TAIL.map(([, y]) => TAIL[0][1] - y)
  for (const side of [-1, 1]) {
    const axis = TAIL.map(([x, y, z]) => [x * side, y, z])
    const chain = springChain(`Haru_TailSpring${side > 0 ? 'L' : 'R'}`, 'head', axis)
    const weights = (p, i) => chainMix('head', chain, stops, TAIL[0][1] - p.getY(i), 0.03)
    for (const lock of LOCKS) {
      const path = axis.map(([x, y, z], i) => {
        const spread = Math.min(1, i / 1.6)
        return [
          x + side * lock.out * spread,
          TIE[1] - (TIE[1] - y) * lock.reach + (i === 0 ? 0.004 : 0),
          z - lock.back * spread,
        ]
      })
      const shape = { ...lock, thick: lock.width * 0.5, turns: 1.55, facing: [side, 0, -0.6] }
      add('Haru_HairTail', wavyLock(T, path, shape), hair, 'head', weights)
    }
    tie({ T, add, ribbon, side })
  }
  ahoge({ T, add, hair, springChain })
}

function tie({ T, add, ribbon, side }) {
  const [x, y, z] = TIE
  for (const turn of [-1, 1]) {
    const loop = new T.SphereGeometry(1, 24, 14).translate(1, 0, 0)
    const p = loop.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.3 + 0.35 * p.getX(i)))
    loop.computeVertexNormals()
    loop
      .scale(0.021, 0.024, 0.009)
      .rotateZ(turn > 0 ? 0.5 : Math.PI - 0.5)
      .rotateY(side * 1.9)
      .translate(x * side + side * 0.018, y + 0.002, z - 0.008)
    add('Haru_HairBow', loop, ribbon, 'head')
  }
  const knot = new T.SphereGeometry(0.0105, 20, 14).translate(x * side + side * 0.02, y, z - 0.008)
  add('Haru_HairBow', knot, ribbon, 'head')
}

/** One stray strand on the crown: the lightest thing on her, so it is the first to answer a move. */
function ahoge({ T, add, hair, springChain }) {
  const path = [
    [0.008, 1.588, 0.0],
    [0.016, 1.618, 0.012],
    [0.034, 1.636, 0.034],
    [0.058, 1.628, 0.056],
  ]
  const chain = springChain('Haru_AhogeSpring', 'head', path)
  const shape = { width: 0.0085, thick: 0.004, wave: 0, turns: 0, phase: 0, facing: [0, 1, 0.6] }
  const stops = [0, 0.33, 0.66, 1]
  add('Haru_HairAhoge', wavyLock(T, path, shape), hair, 'head', (_, vertex) =>
    chainMix('head', chain, stops, Math.floor(vertex / 15) / 96, 0.14),
  )
}
