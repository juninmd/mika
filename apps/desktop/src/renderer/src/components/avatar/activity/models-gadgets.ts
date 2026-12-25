/** Things she works with. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { glow, group, paint, part, toon } from '../props/prop-kit'
import type { PropClock } from '../props/prop-types'

const UPRIGHT_DISC = [Math.PI / 2, 0, 0] as const
const cylinder = (top: number, bottom: number, height: number, sides = 24) =>
  new THREE.CylinderGeometry(top, bottom, height, sides)
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z)

const LENS_HEIGHT = 0.128
export function buildMagnifier(): THREE.Group {
  return group(
    part(cylinder(0.0085, 0.0105, 0.1), toon(FX.violetDeep), [0, 0.005, 0]),
    part(cylinder(0.0095, 0.0095, 0.014), toon(FX.gold), [0, 0.06, 0]),
    part(new THREE.TorusGeometry(0.052, 0.0065, 12, 44), toon(FX.gold), [0, LENS_HEIGHT, 0]),
    part(new THREE.CircleGeometry(0.05, 36), toon(FX.waterLight, 0.28), [0, LENS_HEIGHT, 0]),
    part(
      new THREE.TorusGeometry(0.038, 0.003, 6, 16, 0.9),
      glow(FX.white, 0.8),
      [0, LENS_HEIGHT, 0.002],
      [0, 0, Math.PI * 0.6],
    ),
  )
}

const FLASH = 'flash'
export function buildCamera(): THREE.Group {
  const light = part(new THREE.CircleGeometry(0.06, 28), glow(FX.flameCore, 0), [0.04, 0.05, 0.03])
  light.name = FLASH
  return group(
    part(box(0.15, 0.084, 0.04), toon(FX.pink)),
    part(box(0.152, 0.026, 0.042), toon(FX.white), [0, 0.018, 0]),
    part(box(0.05, 0.02, 0.034), toon(FX.white), [0, 0.05, 0]),
    part(cylinder(0.031, 0.034, 0.034, 30), toon(FX.ink), [0, -0.004, 0.034], UPRIGHT_DISC),
    part(new THREE.TorusGeometry(0.031, 0.004, 10, 32), toon(FX.steel), [0, -0.004, 0.051]),
    part(new THREE.CircleGeometry(0.026, 28), toon(FX.waterDeep), [0, -0.004, 0.0515]),
    part(new THREE.CircleGeometry(0.007, 14), toon(FX.waterLight), [-0.009, 0.006, 0.052]),
    part(cylinder(0.008, 0.008, 0.01, 16), toon(FX.rose), [-0.052, 0.046, 0]),
    part(box(0.026, 0.014, 0.004), toon(FX.flameCore), [0.05, 0.018, 0.022]),
    light,
  )
}

/** One shot shortly after she takes aim, then one every few seconds. */
export function shootCamera(root: THREE.Object3D, { time }: PropClock): void {
  const since = (((time - 1.3) % 3.2) + 3.2) % 3.2
  const flash = root.getObjectByName(FLASH) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  const power = time < 1.3 ? 0 : Math.exp(-since * 9)
  flash.material.opacity = power
  flash.scale.setScalar(1 + power * 2.4)
}

export function buildBinoculars(): THREE.Group {
  const pair = group(part(box(0.034, 0.018, 0.03), toon(FX.steelDeep), [0, 0.004, 0]))
  for (const side of [1, -1]) {
    const x = side * 0.034
    pair.add(
      part(cylinder(0.029, 0.021, 0.075, 28), toon(FX.violetDeep), [x, 0, 0.012], UPRIGHT_DISC),
      part(new THREE.TorusGeometry(0.0285, 0.004, 10, 30), toon(FX.gold), [x, 0, 0.049]),
      part(new THREE.CircleGeometry(0.0265, 28), toon(FX.sky), [x, 0, 0.0498]),
      part(new THREE.CircleGeometry(0.007, 14), toon(FX.white), [x - 0.009, 0.01, 0.0505]),
    )
  }
  return pair
}

const HANDS = ['minute', 'hour'] as const
export function buildClock(): THREE.Group {
  const clock = group(
    part(cylinder(0.052, 0.052, 0.034, 36), toon(FX.rose), [0, 0.066, 0], UPRIGHT_DISC),
    part(new THREE.CircleGeometry(0.044, 36), toon(FX.cream), [0, 0.066, 0.0176]),
    part(new THREE.TorusGeometry(0.02, 0.003, 8, 20, Math.PI), toon(FX.goldDeep), [0, 0.126, 0]),
  )
  for (const side of [1, -1]) {
    clock.add(
      part(
        new THREE.SphereGeometry(0.02, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        toon(FX.gold),
        [side * 0.029, 0.116, 0],
        [0, 0, -side * 0.5],
      ),
      part(cylinder(0.004, 0.005, 0.03, 10), toon(FX.goldDeep), [side * 0.03, 0.014, 0], [0, 0, side * 0.4]),
    )
  }
  for (let hour = 0; hour < 12; hour++) {
    const angle = (hour / 12) * Math.PI * 2
    const at = [Math.sin(angle) * 0.036, 0.066 + Math.cos(angle) * 0.036, 0.018] as const
    clock.add(part(new THREE.CircleGeometry(hour % 3 ? 0.0018 : 0.0035, 10), toon(FX.ink), at))
  }
  HANDS.forEach((name, i) => {
    const length = i ? 0.019 : 0.031
    const hand = group(part(box(0.0035, length, 0.001), toon(FX.ink), [0, length / 2, 0]))
    hand.position.set(0, 0.066, 0.0188 + i * 0.001)
    hand.name = name
    clock.add(hand)
  })
  return clock
}

export function runClock(root: THREE.Object3D, { time }: PropClock): void {
  const [minute, hour] = HANDS.map((name) => root.getObjectByName(name))
  if (minute) minute.rotation.z = -time * 2.4
  if (hour) hour.rotation.z = -1.2 - time * 0.2
}

export function buildCalculator(): THREE.Group {
  const calculator = group(
    part(box(0.078, 0.118, 0.014), toon(FX.mint)),
    part(box(0.062, 0.026, 0.004), toon(FX.ink), [0, 0.038, 0.007]),
    part(box(0.03, 0.01, 0.001), glow(FX.lemon, 0.9), [0.012, 0.038, 0.0095]),
  )
  for (let key = 0; key < 16; key++) {
    const at = [-0.0255 + (key % 4) * 0.017, 0.012 - Math.floor(key / 4) * 0.0165, 0.008] as const
    calculator.add(part(box(0.012, 0.011, 0.006), toon(key % 4 === 3 ? FX.orange : FX.white), at))
  }
  return calculator
}

export function buildRemote(): THREE.Group {
  const remote = group(
    part(new THREE.CapsuleGeometry(0.016, 0.11, 8, 20), toon(FX.ink)),
    part(cylinder(0.006, 0.006, 0.006, 16), toon(FX.rose), [0, 0.05, 0.0155], UPRIGHT_DISC),
    part(new THREE.TorusGeometry(0.0085, 0.0024, 8, 22), toon(FX.steel), [0, 0.028, 0.0155]),
    part(new THREE.SphereGeometry(0.007, 14, 10), glow(FX.rose, 0.9), [0, 0.07, 0]),
  )
  for (let i = 0; i < 6; i++) {
    const at = [i % 2 ? 0.006 : -0.006, 0.006 - Math.floor(i / 2) * 0.013, 0.0155] as const
    remote.add(part(new THREE.SphereGeometry(0.0036, 10, 8), toon([FX.sky, FX.lemon, FX.mint][i % 3]), at))
  }
  return remote
}

export function buildWrench(): THREE.Group {
  const jaw = new THREE.TorusGeometry(0.02, 0.009, 10, 30, Math.PI * 1.5)
  return group(
    part(box(0.016, 0.15, 0.009), toon(FX.steel), [0, 0.035, 0]),
    part(box(0.007, 0.09, 0.0095), toon(FX.steelDeep), [0, 0.03, 0]),
    part(jaw, toon(FX.steel), [0, 0.128, 0], [0, 0, Math.PI * 0.85]),
    part(new THREE.TorusGeometry(0.0125, 0.006, 10, 22), toon(FX.steel), [0, -0.046, 0]),
  )
}

export function buildMegaphone(): THREE.Group {
  const cone = new THREE.CylinderGeometry(0.062, 0.018, 0.13, 32, 1, true)
  const paper = toon(FX.white)
  paper.side = THREE.DoubleSide
  return group(
    part(cylinder(0.009, 0.0105, 0.075), toon(FX.ink), [0, 0, 0]),
    part(cone, paper, [0, 0.055, 0.075], UPRIGHT_DISC),
    part(new THREE.TorusGeometry(0.062, 0.006, 10, 36), toon(FX.rose), [0, 0.055, 0.14]),
    part(cylinder(0.02, 0.02, 0.05, 24), toon(FX.rose), [0, 0.055, -0.005], UPRIGHT_DISC),
    part(cylinder(0.012, 0.017, 0.018, 20), toon(FX.ink), [0, 0.055, -0.038], UPRIGHT_DISC),
  )
}

const PIPS = [
  [[0, 0]],
  [
    [-1, -1],
    [1, 1],
  ],
  [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
]
const face = (pips: number[][]) =>
  paint(128, (g, size) => {
    g.fillStyle = FX.white
    g.fillRect(0, 0, size, size)
    g.fillStyle = pips.length === 1 ? FX.rose : FX.ink
    for (const [x, y] of pips) {
      g.beginPath()
      g.arc(size / 2 + x * 32, size / 2 + y * 32, pips.length === 1 ? 20 : 12, 0, Math.PI * 2)
      g.fill()
    }
  })

const DIE = 0.052
export function buildDie(): THREE.Group {
  // Opposite faces add up to seven, as on a real one: +X, -X, +Y, -Y, +Z, -Z.
  const faces = [3, 4, 2, 5, 1, 6].map((n) => new THREE.MeshToonMaterial({ map: face(PIPS[n - 1]) }))
  const die = new THREE.Mesh(box(DIE, DIE, DIE), faces)
  die.position.y = DIE / 2
  return group(die as unknown as THREE.Mesh)
}

const TOSS_SEC = 1.5
const REST_SHARE = 0.4
/** Up out of the palm and back into it, landing on a face each time. */
export function tossDie(root: THREE.Object3D, { time }: PropClock): void {
  const throws = Math.floor(time / TOSS_SEC)
  const flight = Math.max(0, (time / TOSS_SEC - throws - REST_SHARE) / (1 - REST_SHARE))
  const die = root.children[0]
  die.position.y = DIE / 2 + 4 * 0.13 * flight * (1 - flight)
  die.rotation.set((throws + flight) * Math.PI * 1.5, 0.35, (throws + flight) * Math.PI)
}
