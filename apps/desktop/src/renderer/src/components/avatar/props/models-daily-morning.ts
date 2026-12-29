/** Bathroom and breakfast. Origin of each model: where the hand holds it, or the floor under it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { buildClock, runClock } from '../activity/models-gadgets'
import { bell } from '../vrm-keyframes'
import { ball, named, rod, slab, tube } from './models-daily-kit'
import { cylinder, glow, group, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

/** When the alarm goes off, and when her hand lands on it. */
export const ALARM = { rings: 0.27, hit: 0.54 } as const

export function buildAlarm(): THREE.Group {
  const clock = buildClock()
  clock.scale.setScalar(1.25)
  return group(clock)
}

/** Hops and shivers while it rings, squashed for a moment by the slap. */
export function ringAlarm(root: THREE.Object3D, clock: PropClock): void {
  runClock(root, clock)
  const { progress, time } = clock
  const ringing = stretch(progress, ALARM.rings, ALARM.rings + 0.02) * (progress < ALARM.hit ? 1 : 0)
  root.rotation.z += Math.sin(time * 74) * 0.13 * ringing
  root.position.y += Math.abs(Math.sin(time * 21)) * 0.014 * ringing
  root.scale.y *= 1 - 0.3 * bell((progress - ALARM.hit + 0.005) / 0.05)
}

const SHOWER_TOP = 1.98
/** Rail behind her, arm over her head, and a wide head pouring down. */
export function buildShower(): THREE.Group {
  const head = turned([
    [0, 0.03],
    [0.02, 0.028],
    [0.03, 0.012],
    [0.105, 0.004],
    [0.105, -0.008],
    [0, -0.01],
  ])
  const nozzles = Array.from({ length: 18 }, (_, i) => {
    const [ring, angle] = [i < 6 ? 0.035 : 0.075, (i / (i < 6 ? 6 : 12)) * Math.PI * 2]
    return ball(0.0045, FX.steelDeep, [Math.cos(angle) * ring, -0.011, Math.sin(angle) * ring])
  })
  const rose = group(part(head, toon(FX.steel)), ...nozzles)
  rose.position.set(0, SHOWER_TOP - 0.05, 0.06)
  return group(
    tube(
      [
        [0, 0.02, -0.3],
        [0, 1, -0.3],
        [0, SHOWER_TOP - 0.08, -0.3],
        [0, SHOWER_TOP + 0.02, -0.2],
        [0, SHOWER_TOP + 0.03, -0.04],
        [0, SHOWER_TOP - 0.02, 0.06],
      ],
      0.013,
      FX.steel,
      60,
    ),
    rod([-0.09, 1.02, -0.3], [0.09, 1.02, -0.3], 0.018, FX.steelDeep),
    ball(0.028, FX.rose, [-0.1, 1.02, -0.3]),
    ball(0.028, FX.sky, [0.1, 1.02, -0.3]),
    part(cylinder(0.05, 0.05, 0.012, 28), toon(FX.steelDeep), [0, 0.006, -0.3]),
    rose,
  )
}

const FOAM: readonly (readonly [number, number, number, number])[] = [
  [0, 0.235, -0.01, 0.062],
  [0.062, 0.215, 0.012, 0.047],
  [-0.062, 0.215, 0.012, 0.049],
  [0.025, 0.21, 0.06, 0.042],
  [-0.033, 0.213, 0.057, 0.044],
  [0.04, 0.21, -0.062, 0.05],
  [-0.042, 0.21, -0.058, 0.048],
  [0.098, 0.175, -0.005, 0.034],
  [-0.099, 0.178, -0.003, 0.036],
  [0.012, 0.285, -0.004, 0.038],
  [-0.02, 0.315, 0, 0.022],
]
/** A cap of foam on her hair; it grows with the scrubbing and the rinse takes it away. */
export function buildFoamCap(): THREE.Group {
  return group(...FOAM.map(([x, y, z, radius], i) => ball(radius, i % 3 ? FX.white : FX.snow, [x, y, z])))
}
export function lather(root: THREE.Object3D, { progress, time }: PropClock): void {
  const amount = stretch(progress, 0.2, 0.52) * (1 - stretch(progress, 0.66, 0.84))
  root.children.forEach((puff, i) => {
    const late = Math.min(1, Math.max(0, amount * 2 - i / root.children.length))
    puff.scale.setScalar(Math.max(0.001, late * (1 + 0.06 * Math.sin(time * 9 + i * 1.9))))
  })
}

export function buildRubberDuck(): THREE.Group {
  const eyes = [1, -1].map((side) => ball(0.0058, FX.ink, [side * 0.017, 0.098, 0.052]))
  const wings = [1, -1].map((side) => ball(0.026, FX.gold, [side * 0.047, 0.044, -0.008], [0.35, 0.7, 1.1]))
  return group(
    ball(0.052, FX.lemon, [0, 0.04, 0], [1, 0.78, 1.2]),
    ball(0.034, FX.lemon, [0, 0.092, 0.03]),
    ball(0.02, FX.lemon, [0, 0.062, -0.062], [0.8, 0.9, 0.8]),
    ball(0.016, FX.orange, [0, 0.086, 0.063], [1.1, 0.45, 1]),
    ...wings,
    ...eyes,
  )
}
export function bobDuck(root: THREE.Object3D, { time }: PropClock): void {
  root.rotation.set(0, -0.5 + Math.sin(time * 1.6) * 0.2, Math.sin(time * 3.2) * 0.12)
}

/** Metres from the fist to the bristles. */
export const BRUSH_TIP = 0.135
export function buildToothbrush(): THREE.Group {
  const tufts = Array.from({ length: 5 }, (_, i) =>
    part(
      cylinder(0.0042, 0.0042, 0.013, 8),
      toon(i % 2 ? FX.sky : FX.white),
      [0, 0.119 + i * 0.0075, 0.01],
      [1.57, 0, 0],
    ),
  )
  return group(
    rod([0, -0.05, 0], [0, 0.045, 0], 0.0078, FX.pink, 0.0062),
    rod([0, 0.045, 0], [0, 0.112, 0], 0.006, FX.white, 0.004),
    ball(0.0085, FX.pink, [0, -0.05, 0]),
    slab(
      [
        [-0.0065, 0.108],
        [0.0065, 0.108],
        [0.0075, 0.15],
        [0, 0.158],
        [-0.0075, 0.15],
      ],
      0.007,
      toon(FX.white),
      0.0015,
    ),
    ...tufts,
  )
}

/** Foam round her lips while she brushes. */
export function buildToothFoam(): THREE.Group {
  const beads: readonly (readonly [number, number, number])[] = [
    [-0.013, -0.006, 0.0075],
    [0.011, -0.008, 0.007],
    [-0.002, -0.014, 0.0085],
    [0.02, -0.001, 0.005],
    [-0.021, 0, 0.0052],
    [0.006, -0.022, 0.0052],
  ]
  return group(...beads.map(([x, y, radius]) => ball(radius, FX.white, [x, y, 0.004])))
}
export function foamUp(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.children.forEach((bead, i) => {
    const grown = stretch(progress, 0.34 + i * 0.03, 0.44 + i * 0.03)
    bead.scale.setScalar(Math.max(0.001, grown * (1 + 0.14 * Math.sin(time * 12 + i * 2))))
  })
}

export function buildCup(): THREE.Group {
  const wall = turned([
    [0, -0.045],
    [0.026, -0.045],
    [0.034, 0.045],
    [0.03, 0.045],
    [0.026, -0.036],
  ])
  return group(
    part(wall, toon(FX.mint)),
    part(cylinder(0.0285, 0.0285, 0.002, 26), toon(FX.waterLight), [0, 0.028, 0]),
    part(new THREE.TorusGeometry(0.0325, 0.0024, 8, 32), toon(FX.white), [0, 0.044, 0], [Math.PI / 2, 0, 0]),
  )
}

/** The slice leaves the slot here and is between her teeth `TOAST_FLIES` later. */
export const TOAST_POP = 0.42
export const TOAST_FLIES = 0.14

export function buildToaster(): THREE.Group {
  const profile: [number, number][] = [
    [-0.078, -0.052],
    [0.078, -0.052],
    [0.084, 0.03],
    [0.06, 0.058],
    [-0.06, 0.058],
    [-0.084, 0.03],
  ]
  const heart = [-0.014, 0.014].map((x) => ball(0.017, FX.white, [x, 0.008, 0.054], [1, 1, 0.25]))
  return group(
    slab(profile, 0.104, toon(FX.rose), 0.014),
    part(new THREE.BoxGeometry(0.112, 0.006, 0.018), toon(FX.soot), [0, 0.0725, 0.02]),
    part(new THREE.BoxGeometry(0.112, 0.006, 0.018), toon(FX.soot), [0, 0.0725, -0.02]),
    part(new THREE.BoxGeometry(0.17, 0.014, 0.096), toon(FX.ink), [0, -0.068, 0]),
    named('hot', part(new THREE.BoxGeometry(0.1, 0.002, 0.012), glow(FX.flame, 0.9), [0, 0.0765, 0.02])),
    named('lever', group(rod([0.09, 0, 0], [0.112, 0, 0], 0.005, FX.steel), ball(0.011, FX.ink, [0.114, 0, 0]))),
    ...heart,
    part(new THREE.ConeGeometry(0.0225, 0.03, 4), toon(FX.white), [0, -0.012, 0.054], [Math.PI, 0.785, 0]),
  )
}
export function springToaster(root: THREE.Object3D, { progress, time }: PropClock): void {
  const down = progress < TOAST_POP
  const hot = root.getObjectByName('hot') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined
  if (hot) hot.material.opacity = down ? 0.55 + 0.35 * Math.sin(time * 9) : 0.15
  const lever = root.getObjectByName('lever')
  if (lever) lever.position.y = down ? -0.028 : 0.028
  if (down) root.rotation.z += Math.sin(time * 60) * 0.012 * stretch(progress, 0.3, TOAST_POP)
  root.position.y -= bell((progress - TOAST_POP) / 0.05) * 0.02
}

const CRUST: [number, number][] = [
  [-0.038, -0.042],
  [0.038, -0.042],
  [0.038, 0.012],
  [0.05, 0.022],
  [0.046, 0.044],
  [0.02, 0.052],
  [-0.02, 0.052],
  [-0.046, 0.044],
  [-0.05, 0.022],
  [-0.038, 0.012],
]
export const buildToast = (): THREE.Group =>
  group(
    slab(CRUST, 0.013, toon(FX.crust), 0.003),
    slab(
      CRUST.map(([x, y]): [number, number] => [x * 0.86, y * 0.86]),
      0.0145,
      toon(FX.dough),
      0.002,
    ),
  )

/** From the slot to her lips, seen from the middle of her hands. */
const MOUTH = new THREE.Vector3(0.008, 0.385, -0.145)
/** In the slot, then through the air in one turn. */
export function popToast(root: THREE.Object3D, { progress }: PropClock): void {
  const air = Math.min(1, Math.max(0, (progress - TOAST_POP) / TOAST_FLIES))
  root.scale.setScalar(1)
  root.position.addScaledVector(MOUTH, air)
  root.position.y += 0.03 + 0.95 * air * (1 - air) - 0.03 * air
  root.rotation.set(-0.5 * air, 0, Math.PI * 2 * air)
}
/** Held by the teeth, shorter with every bite. */
export function munchToast(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.scale.setScalar(1)
  const eaten = stretch(progress, 0.6, 0.9)
  root.scale.y = 1 - 0.75 * eaten
  root.position.z += 0.012
  root.position.y -= 0.03 * (1 - eaten)
  root.rotation.set(-0.5 + Math.sin(time * 17) * 0.06, 0, 0.12)
}
