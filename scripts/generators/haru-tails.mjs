/** Loose wavy low ponytail, and the chains that let the fringe and side locks move on the head. */
import { chainMix, strongest } from './haru-springs.mjs'
import { smooth } from './haru-warp.mjs'

const TIE = [0.034, 1.385, -0.118]
// Down the tail, from the nape: it leaves the head backward and falls behind her left shoulder.
const TAIL = [
  TIE,
  [0.056, 1.325, -0.142],
  [0.076, 1.24, -0.14],
  [0.088, 1.145, -0.128],
  [0.092, 1.045, -0.122],
  [0.086, 0.94, -0.128],
]
const LOCK_STOPS = [1.45, 1.39, 1.335, 1.268]
const LOCK_Z = [0.035, 0.037, 0.047, 0.086]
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
        LOCK_STOPS.map((y, i) => [side * 0.088, y, LOCK_Z[i]]),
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

// Offsets across the tail (out, back), length share and look of each lock.
const LOCKS = [
  { out: 0, back: 0, reach: 1, width: 0.034, wave: 0.013, phase: 0.3 },
  { out: 0.026, back: 0.004, reach: 0.93, width: 0.028, wave: 0.015, phase: 1.7 },
  { out: -0.026, back: 0.006, reach: 0.96, width: 0.028, wave: 0.014, phase: 3.1 },
  { out: 0.012, back: 0.02, reach: 0.88, width: 0.026, wave: 0.016, phase: 4.4 },
  { out: -0.014, back: 0.02, reach: 0.9, width: 0.026, wave: 0.015, phase: 5.5 },
  { out: 0.042, back: 0.008, reach: 0.74, width: 0.016, wave: 0.018, phase: 2.4 },
  { out: -0.04, back: 0.01, reach: 0.7, width: 0.016, wave: 0.017, phase: 0.9 },
]

export function addTail({ T, add, hair, ribbon, springChain }) {
  const stops = TAIL.map(([, y]) => TIE[1] - y)
  const chain = springChain('Haru_TailSpring', 'head', TAIL)
  const weights = (p, i) => chainMix('head', chain, stops, TIE[1] - p.getY(i), 0.03)
  for (const lock of LOCKS) {
    const path = TAIL.map(([x, y, z], i) => {
      const spread = Math.min(1, i / 1.8)
      return [x + lock.out * spread, TIE[1] - (TIE[1] - y) * lock.reach + (i === 0 ? 0.006 : 0), z - lock.back * spread]
    })
    const shape = { ...lock, thick: lock.width * 0.5, turns: 1.7, facing: [0.15, 0, -1] }
    add('Haru_HairTail', wavyLock(T, path, shape), hair, 'head', weights)
  }
  const band = new T.TorusGeometry(0.018, 0.0065, 16, 48).rotateX(Math.PI / 2 - 0.5)
  add('Haru_HairTie', band.translate(TIE[0] + 0.005, TIE[1] - 0.012, TIE[2] - 0.006), ribbon, 'head')
}
