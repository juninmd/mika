/** Brazilian cups, pots and pans. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { type Keyframes, sampleKeys } from '../vrm-keyframes'
import { box, cylinder, group, paint, part, stretch, toon, turned, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const DOWN = new THREE.Vector3(0, -1, 0)
const aim = new THREE.Vector3()

const GLASS = { bottom: -0.05, height: 0.125 }
/** From the grip to the end of the straw. */
export const CANE_STRAW = 0.18
/** Tall glass of garapa: green, foamy on top, with ice and a slice of lime on the rim. */
export function buildCaneJuice(): THREE.Group {
  const { bottom, height } = GLASS
  const juice = part(cylinder(0.0325, 0.0262, height * 0.86, 32).translate(0, height * 0.43, 0), toon(FX.cane), [
    0,
    bottom + 0.004,
    0,
  ])
  juice.name = 'juice'
  const foam = part(cylinder(0.0326, 0.032, 0.008, 32), toon(FX.white), [0, bottom + height * 0.88, 0])
  foam.name = 'foam'
  const ice = [0, 1, 2].map((i) => {
    const cube = part(box(0.016, 0.016, 0.016), toon(FX.waterLight, 0.6), [
      Math.cos(i * 2.1) * 0.016,
      0.012 - i * 0.02,
      Math.sin(i * 2.1) * 0.016 + 0.008,
    ])
    cube.rotation.set(i, i * 2, 0.4)
    return cube
  })
  const lime = group(
    part(cylinder(0.02, 0.02, 0.005, 26), toon(FX.leaf)),
    part(cylinder(0.0168, 0.0168, 0.0056, 26), toon(FX.cane)),
    ...Array.from({ length: 3 }, (_, i) =>
      part(box(0.033, 0.006, 0.0016), toon(FX.cream), [0, 0, 0], [0, (i * Math.PI) / 3, 0]),
    ),
  )
  lime.position.set(0.034, bottom + height, 0.004)
  lime.rotation.set(Math.PI / 2, 0, 0.3)
  const straw = part(cylinder(0.0046, 0.0046, 0.21, 14), toon(FX.leafDeep), [0, CANE_STRAW - 0.105, 0])
  return group(
    juice,
    foam,
    ...ice,
    straw,
    lime,
    part(cylinder(0.036, 0.0285, height, 32), toon(FX.white, 0.22), [0, bottom + height / 2, 0]),
  )
}

/** Two long sips empty most of the glass; the foam rides down with the juice. */
export function sipCaneJuice(root: THREE.Object3D, { progress }: PropClock): void {
  const level = 1 - 0.34 * stretch(progress, 0.32, 0.46) - 0.36 * stretch(progress, 0.59, 0.69)
  const { bottom, height } = GLASS
  root.getObjectByName('juice')?.scale.setY(level)
  const foam = root.getObjectByName('foam')
  foam?.position.setY(bottom + 0.004 + height * 0.86 * level)
  foam?.scale.set(0.8 + 0.2 * level, 1, 0.8 + 0.2 * level)
}

/** From the grip to the mouthpiece of the bomba. */
export const BOMBA_TIP = 0.15
/** Chimarrão: a gourd with a silver rim, a bank of green mate and the bomba standing in it. */
export function buildChimarrao(): THREE.Group {
  const gourd = turnedSmooth([
    [0.0001, -0.062],
    [0.024, -0.056],
    [0.042, -0.026],
    [0.04, 0.004],
    [0.031, 0.022],
    [0.036, 0.042],
  ])
  const mate = part(
    new THREE.SphereGeometry(0.034, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    toon(FX.mate),
    [0.004, 0.034, 0],
  )
  mate.scale.y = 0.42
  const leaves = Array.from({ length: 14 }, (_, i) =>
    part(
      box(0.006, 0.0014, 0.003),
      toon(i % 2 ? FX.leaf : FX.leafDeep),
      [Math.cos(i * 2.4) * 0.006 * Math.sqrt(i), 0.0485 - i * 0.0006, Math.sin(i * 2.4) * 0.006 * Math.sqrt(i)],
      [0.2, i, 0.2],
    ),
  )
  return group(
    part(gourd, toon(FX.wood)),
    part(new THREE.TorusGeometry(0.0365, 0.0042, 10, 36), toon(FX.steel), [0, 0.041, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.0315, 0.0018, 8, 36), toon(FX.gold), [0, 0.022, 0], [Math.PI / 2, 0, 0]),
    mate,
    ...leaves,
    part(cylinder(0.0032, 0.0032, 0.1, 12), toon(FX.steel), [0, BOMBA_TIP - 0.05, 0]),
    part(cylinder(0.0046, 0.0046, 0.016, 12), toon(FX.gold), [0, 0.092, 0]),
    part(cylinder(0.0042, 0.0032, 0.014, 12), toon(FX.gold), [0, BOMBA_TIP - 0.007, 0]),
  )
}

/** Enamel pot with white flecks, held by the handle; the spout points to her left hand. */
export function buildCoffeePot(): THREE.Group {
  const enamel = paint(128, (g, size) => {
    g.fillStyle = FX.waterDeep
    g.fillRect(0, 0, size, size)
    g.fillStyle = FX.waterLight
    for (let i = 0; i < 90; i++) g.fillRect((i * 53.1) % size, (i * 97.7) % size, 2 + (i % 2), 2)
  })
  const body = turned(
    [
      [0.0001, -0.055],
      [0.047, -0.055],
      [0.05, -0.05],
      [0.036, 0.04],
      [0.034, 0.045],
      [0.0001, 0.045],
    ],
    36,
  )
  const spout = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.038, -0.028, 0),
    new THREE.Vector3(0.062, -0.012, 0),
    new THREE.Vector3(0.078, 0.022, 0),
    new THREE.Vector3(0.092, 0.05, 0),
  ])
  const handle = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.034, 0.03, 0),
    new THREE.Vector3(-0.068, 0.032, 0),
    new THREE.Vector3(-0.076, -0.004, 0),
    new THREE.Vector3(-0.046, -0.036, 0),
  ])
  const pot = group(
    part(body, new THREE.MeshToonMaterial({ map: enamel })),
    part(new THREE.TubeGeometry(spout, 20, 0.0085, 14), toon(FX.waterDeep)),
    part(new THREE.TubeGeometry(handle, 24, 0.0058, 12), toon(FX.ink)),
    part(new THREE.TorusGeometry(0.0355, 0.003, 8, 36), toon(FX.ink), [0, 0.044, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.SphereGeometry(0.0345, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(FX.waterDeep), [0, 0.044, 0]),
    part(new THREE.SphereGeometry(0.0075, 14, 10), toon(FX.ink), [0, 0.062, 0]),
  )
  pot.children[4].scale.y = 0.4
  pot.position.x = 0.072
  return group(pot)
}

export const POUR = [0.29, 0.48] as const
const TIP: Keyframes = [
  [POUR[0] - 0.05, 0],
  [POUR[0] + 0.03, 1],
  [POUR[1] - 0.03, 1],
  [POUR[1] + 0.04, 0],
]
export function tipPot(root: THREE.Object3D, { progress }: PropClock): void {
  root.rotateZ(-0.8 * sampleKeys(TIP, progress))
}

const COFFEE = { bottom: -0.03, height: 0.066 }
/** The fluted tumbler every Brazilian bakery serves coffee in. */
export function buildCoffeeGlass(): THREE.Group {
  const { bottom, height } = COFFEE
  const coffee = part(cylinder(0.0262, 0.0202, height * 0.8, 28).translate(0, height * 0.4, 0), toon(FX.coffee), [
    0,
    bottom + 0.004,
    0,
  ])
  coffee.name = 'coffee'
  const flutes = Array.from({ length: 14 }, (_, i) => {
    const turn = (i / 14) * Math.PI * 2
    const flute = part(cylinder(0.0016, 0.0013, height * 0.66, 6), toon(FX.white, 0.22), [
      Math.cos(turn) * 0.0248,
      bottom + height * 0.36,
      Math.sin(turn) * 0.0248,
    ])
    return flute
  })
  return group(
    coffee,
    ...flutes,
    part(cylinder(0.0292, 0.0225, height, 28), toon(FX.white, 0.1), [0, bottom + height / 2, 0]),
    part(
      new THREE.TorusGeometry(0.029, 0.0013, 8, 32),
      toon(FX.white, 0.8),
      [0, bottom + height, 0],
      [Math.PI / 2, 0, 0],
    ),
  )
}

const LEVEL: Keyframes = [
  [POUR[0] + 0.02, 0.02],
  [POUR[1], 1],
  [0.59, 1],
  [0.69, 0.35],
]
/** Fills under the stream, then leans toward her lips. */
export function fillCoffee(root: THREE.Object3D, { progress }: PropClock): void {
  root.getObjectByName('coffee')?.scale.setY(sampleKeys(LEVEL, progress))
  root.rotateX(-0.75 * stretch(progress, 0.56, 0.61) * (1 - stretch(progress, 0.69, 0.74)))
}

const FALL = 0.125
/** The thread of coffee between the spout and the glass, standing on the glass. */
export function buildCoffeeStream(): THREE.Group {
  return group(
    part(cylinder(0.0034, 0.0021, FALL, 12).translate(0, -FALL / 2, 0), toon(FX.coffee), [0, FALL - 0.012, 0]),
  )
}
export function runStream(root: THREE.Object3D, { progress, time }: PropClock): void {
  const [falling, over] = [
    stretch(progress, POUR[0], POUR[0] + 0.03),
    stretch(progress, POUR[1] - 0.05, POUR[1] - 0.02),
  ]
  const thread = root.children[0]
  thread.visible = falling > 0.01 && over < 1
  thread.scale.set(1 + Math.sin(time * 31) * 0.12, Math.max(0.01, falling * (1 - over)), 1)
  // It ends by letting go of the spout, not of the glass.
  thread.position.y = FALL - 0.012 - over * FALL
}

/** Brigadeiro straight from the pan: a small pot by its long handle, her left hand on it. */
export function buildBrigadeiroPan(): THREE.Group {
  const wall = turned(
    [
      [0.0001, -0.022],
      [0.06, -0.022],
      [0.064, -0.017],
      [0.066, 0.026],
      [0.063, 0.026],
      [0.06, 0.006],
      [0.0001, 0.006],
    ],
    40,
  )
  const swirl = [0.044, 0.028, 0.013].map((radius, i) =>
    part(
      new THREE.TorusGeometry(radius, 0.0042, 8, 32, 5.2),
      toon(FX.coffee),
      [0, 0.0085, 0],
      [Math.PI / 2, 0, i * 1.4],
    ),
  )
  const pan = group(
    part(wall, toon(FX.steel)),
    part(new THREE.CircleGeometry(0.0605, 36), toon(FX.coffee), [0, 0.0085, 0], [-Math.PI / 2, 0, 0]),
    ...swirl,
  )
  pan.position.x = -0.135
  // Leans to the viewer, who would only see the outside of it otherwise.
  pan.rotation.x = 0.42
  return group(pan, part(cylinder(0.0075, 0.0085, 0.11, 14), toon(FX.ink), [-0.018, 0.012, 0], [0, 0, Math.PI / 2]))
}

const SPOON = 0.135
export function buildWoodenSpoon(): THREE.Group {
  const bowl = part(new THREE.SphereGeometry(0.017, 22, 14), toon(FX.wood), [0, -SPOON, 0])
  bowl.scale.set(1, 1.35, 0.4)
  const scoop = part(new THREE.SphereGeometry(0.0155, 20, 14), toon(FX.coffee), [0, -SPOON, 0.006])
  scoop.scale.set(1, 1.3, 0.75)
  scoop.name = 'scoop'
  return group(part(cylinder(0.0046, 0.0058, 0.17, 12), toon(FX.wood), [0, -SPOON / 2 + 0.02, 0]), bowl, scoop)
}

/** 0 the spoon is in the pan … 1 it is at her lips; the arm goes there on the same keys. */
export const SPOON_LIFT: Keyframes = [
  [0.34, 0],
  [0.44, 1],
  [0.52, 1],
  [0.62, 0],
  [0.66, 0],
  [0.75, 1],
]
/** A scoop comes up out of the pan and stays behind in her mouth. */
const SCOOP: Keyframes = [
  [0.33, 0],
  [0.36, 1],
  [0.45, 1],
  [0.5, 0.05],
  [0.64, 0.05],
  [0.67, 1],
  [0.76, 1],
  [0.8, 0.05],
]
export function liftSpoon(root: THREE.Object3D, { progress }: PropClock): void {
  const up = sampleKeys(SPOON_LIFT, progress)
  aim.set(0.5 + 0.32 * up, -0.84 + 0.96 * up, -0.08 - 0.5 * up).normalize()
  root.quaternion.setFromUnitVectors(DOWN, aim)
  root
    .getObjectByName('scoop')
    ?.scale.set(1, 1.3, 0.75)
    .multiplyScalar(Math.max(0.05, sampleKeys(SCOOP, progress)))
}
