/** Cleaning and laundry. Origin of each model: the hand that holds it, or the floor. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { clothOf } from './models-brazil-life'
import { ball, named, rod, slab, softBox, tube } from './models-daily-kit'
import { box, cylinder, glow, group, part, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

const UP = new THREE.Vector3(0, 1, 0)
const way = new THREE.Vector3()
const DOWN = -1

/** Held in both hands, it runs from the right one through the left one to the floor. */
export function buildBroom(): THREE.Group {
  const bristles = Array.from({ length: 9 }, (_, i) =>
    part(
      new THREE.ConeGeometry(0.022, 0.17, 7),
      toon(i % 2 ? FX.seed : FX.gold),
      [(i - 4) * 0.021, -0.09, 0],
      [0, 0, (i - 4) * 0.05],
    ),
  )
  const head = named(
    'head',
    group(
      softBox(0.19, 0.03, 0.045, 0.012, FX.rose, [0, 0, 0]),
      ...bristles,
      part(cylinder(0.017, 0.017, 0.04, 16), toon(FX.rose), [0, 0.03, 0]),
    ),
  )
  return group(
    named('stick', part(cylinder(0.0105, 0.0105, 1, 14).translate(0, 0.5, 0), toon(FX.water))),
    ball(0.015, FX.white, [0, -0.12, 0]),
    head,
  )
}
/** Metres from the head's middle to the tips of the bristles. */
const BRISTLES = 0.165
/** Whatever the hands do, the bristles stay on the floor. */
export function sweepFloor(root: THREE.Object3D): void {
  const [stick, , head] = root.children
  way.copy(UP).applyQuaternion(root.quaternion)
  const reach = THREE.MathUtils.clamp(root.position.y / Math.max(0.2, -way.y), 0.9, 1.5) - BRISTLES
  stick.position.y = -0.12
  stick.scale.y = reach + 0.12
  head.position.y = reach
  // Seen from the grip the head hangs the other way up.
  head.rotation.set(Math.PI, 0, 0)
}

const VACUUM_LEAN = 0.27
export function buildVacuum(): THREE.Group {
  const nozzle = named(
    'nozzle',
    group(
      softBox(0.25, 0.045, 0.09, 0.018, FX.violet, [0, 0.026, 0]),
      part(box(0.2, 0.012, 0.004), glow(FX.lemon, 0.9), [0, 0.032, 0.046]),
    ),
  )
  return group(
    named('tube', part(cylinder(0.013, 0.013, 1, 18).translate(0, -0.5, 0), toon(FX.steel))),
    rod([0, 0.06, 0], [0, -0.09, 0], 0.017, FX.ink),
    part(cylinder(0.05, 0.05, 0.2, 30), toon(FX.violet), [0, -0.26, 0.03]),
    part(cylinder(0.0505, 0.0505, 0.08, 30), toon(FX.waterLight, 0.6), [0, -0.33, 0.03]),
    ball(0.05, FX.violetDeep, [0, -0.16, 0.03], [1, 0.4, 1]),
    ball(0.012, FX.rose, [0, -0.17, 0.08]),
    nozzle,
  )
}
/** Leans from the fist to the floor in front of her; the nozzle lies flat on it. */
export function pushVacuum(root: THREE.Object3D, { time }: PropClock): void {
  const height = root.position.y - 0.05
  way.set(0.1, height, -height * VACUUM_LEAN)
  const length = way.length()
  root.quaternion.setFromUnitVectors(UP, way.normalize())
  const pipe = root.getObjectByName('tube')
  const nozzle = root.getObjectByName('nozzle')
  if (pipe) pipe.scale.y = length
  if (!nozzle) return
  nozzle.position.set(0, DOWN * length, 0)
  nozzle.quaternion.copy(root.quaternion).invert()
  nozzle.position.x += Math.sin(time * 60) * 0.0015
}

const TEE: [number, number][] = [
  [-0.075, -0.17],
  [0.075, -0.17],
  [0.078, 0.02],
  [0.125, -0.02],
  [0.158, 0.045],
  [0.085, 0.115],
  [0.035, 0.12],
  [0, 0.1],
  [-0.035, 0.12],
  [-0.085, 0.115],
  [-0.158, 0.045],
  [-0.125, -0.02],
  [-0.078, 0.02],
]
/** T-shirt with a star; its shoulders are at the origin. */
function tee(color: string, badge: string): THREE.Group {
  const shirt = slab(TEE, 0.014, toon(color), 0.004)
  const print = part(new THREE.CircleGeometry(0.03, 28), toon(badge), [0, 0.005, 0.0076])
  const hung = group(shirt, print)
  hung.position.y = -0.11
  return group(hung)
}

export function buildIroningBoard(): THREE.Group {
  const top = slab(
    [
      [-0.42, -0.1],
      [0.3, -0.13],
      [0.4, -0.13],
      [0.4, 0.13],
      [0.3, 0.13],
      [-0.42, 0.1],
      [-0.5, 0],
    ],
    0.034,
    toon(FX.mint),
    0.012,
  )
  top.rotation.x = -Math.PI / 2
  top.position.set(0.04, 0.905, 0.38)
  const shirt = tee(FX.pink, FX.white)
  shirt.rotation.x = -Math.PI / 2
  shirt.position.set(0, 0.928, 0.26)
  shirt.scale.setScalar(1.05)
  return group(
    top,
    shirt,
    softBox(0.17, 0.15, 0.012, 0.005, FX.pink, [0, 0.855, 0.522]),
    softBox(0.17, 0.018, 0.0135, 0.005, FX.rose, [0, 0.795, 0.522]),
    rod([-0.24, 0, 0.32], [0.26, 0.89, 0.32], 0.011, FX.steel),
    rod([0.26, 0, 0.44], [-0.24, 0.89, 0.44], 0.011, FX.steel),
    rod([-0.24, 0.011, 0.24], [-0.24, 0.011, 0.52], 0.013, FX.steelDeep),
    rod([0.26, 0.011, 0.24], [0.26, 0.011, 0.52], 0.013, FX.steelDeep),
  )
}

/** The sole never leaves the board, whatever the breath does to her arm. */
export function restOnBoard(root: THREE.Object3D, { progress }: PropClock): void {
  const on = stretch(progress, 0.2, 0.28) * (1 - stretch(progress, 0.78, 0.84))
  root.position.y += (1.006 - root.position.y) * on
}

/** Handle in the fist, sole 7 cm under it, the nose toward her left. */
export function buildIron(): THREE.Group {
  const outline = (scale: number): [number, number][] =>
    (
      [
        [-0.08, -0.042],
        [0.03, -0.042],
        [0.085, -0.016],
        [0.1, 0],
        [0.085, 0.016],
        [0.03, 0.042],
        [-0.08, 0.042],
      ] as [number, number][]
    ).map(([x, y]) => [x * scale, y * scale])
  const flat = (mesh: THREE.Mesh, y: number) => {
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    return mesh
  }
  return group(
    flat(slab(outline(1.05), 0.01, toon(FX.steel), 0.002), -0.066),
    flat(slab(outline(0.98), 0.036, toon(FX.rose), 0.01), -0.043),
    tube(
      [
        [-0.065, -0.03, 0],
        [-0.058, 0.0, 0],
        [0, 0.008, 0],
        [0.045, -0.002, 0],
        [0.056, -0.03, 0],
      ],
      0.0105,
      FX.white,
    ),
    ball(0.009, FX.lemon, [0.03, -0.022, 0]),
  )
}

/** Height (m) of the line. */
const LINE = 1.72
export function buildClothesLine(): THREE.Group {
  const post = (x: number) => [
    rod([x, 0, -0.1], [x, LINE + 0.05, -0.1], 0.014, FX.wood),
    rod([x, LINE, -0.17], [x, LINE, 0], 0.01, FX.wood),
  ]
  const towel = part(new THREE.PlaneGeometry(0.17, 0.3).translate(0, -0.15, 0), clothOf(FX.sky))
  const stripe = part(new THREE.PlaneGeometry(0.17, 0.035).translate(0, -0.24, 0), clothOf(FX.white), [0, 0, 0.002])
  const linen = named('cloth', group(towel, stripe, ...pegs(0.06)))
  linen.position.set(0.4, LINE, -0.1)
  return group(...post(-0.62), ...post(0.62), rod([-0.62, LINE, -0.1], [0.62, LINE, -0.1], 0.0032, FX.white), linen)
}
function pegs(x: number): THREE.Object3D[] {
  return [-x, x].map((side) => softBox(0.011, 0.044, 0.014, 0.003, FX.rose, [side, 0.006, 0]))
}
export function blowClothes(root: THREE.Object3D, { time }: PropClock): void {
  for (const cloth of root.children.filter(({ name }) => name === 'cloth')) {
    cloth.rotation.x = Math.sin(time * 2.3 + cloth.position.x * 5) * 0.12
  }
}

/** The shirt goes from her hand to the line. */
export const PINNED = 0.54
export const buildWetShirt = (): THREE.Group => tee(FX.lemon, FX.rose)
export function buildHungShirt(): THREE.Group {
  const shirt = tee(FX.lemon, FX.rose)
  const hung = named('cloth', group(shirt, ...pegs(0.055)))
  hung.position.set(-0.36, LINE, -0.1)
  return group(hung)
}
/** At full size from the first frame: it takes the place of the one in her hand. */
export function hangShirt(root: THREE.Object3D, clock: PropClock): void {
  root.scale.setScalar(1)
  blowClothes(root, clock)
  root.children[0].rotation.z = Math.sin(clock.time * 9) * 0.1 * (1 - stretch(clock.progress, PINNED, PINNED + 0.16))
}

export function buildLaundryBasket(): THREE.Group {
  const weave = Array.from({ length: 4 }, (_, i) =>
    part(
      new THREE.TorusGeometry(0.108 + i * 0.008, 0.0095, 8, 40),
      toon(i % 2 ? FX.creamShade : FX.dough),
      [0, -0.05 + i * 0.026, 0],
      [Math.PI / 2, 0, 0],
    ),
  )
  return group(
    part(cylinder(0.122, 0.1, 0.1, 36), toon(FX.creamShade), [0, -0.012, 0]),
    ...weave,
    ball(0.062, FX.sky, [-0.035, 0.045, 0.02], [1.1, 0.6, 1]),
    ball(0.055, FX.white, [0.045, 0.045, -0.02], [1.1, 0.6, 1]),
    ball(0.045, FX.label, [0.03, 0.05, 0.045], [1.1, 0.6, 1]),
  )
}
