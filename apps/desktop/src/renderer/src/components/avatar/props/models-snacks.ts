/** Things to eat. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { type Keyframes, sampleKeys } from '../vrm-keyframes'
import { box, cylinder, glow, group, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

const DOWN = new THREE.Vector3(0, -1, 0)
const aim = new THREE.Vector3()

const bothSides = (material: THREE.Material) => {
  material.side = THREE.DoubleSide
  return material
}

export function buildRamen(): THREE.Group {
  const bowl = turned([
    [0.026, 0],
    [0.03, 0.006],
    [0.052, 0.024],
    [0.07, 0.058],
    [0.066, 0.058],
    [0.05, 0.03],
    [0, 0.026],
  ])
  const ramen = group(
    part(bowl, toon(FX.tomato)),
    part(new THREE.TorusGeometry(0.068, 0.0028, 8, 40), toon(FX.white), [0, 0.058, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.CircleGeometry(0.064, 32), toon(FX.crust), [0, 0.05, 0], [-Math.PI / 2, 0, 0]),
  )
  for (let i = 0; i < 7; i++) {
    const loop = new THREE.TorusGeometry(0.016 + (i % 3) * 0.006, 0.0032, 6, 20)
    const angle = i * 2.4
    ramen.add(part(loop, toon(FX.seed), [Math.cos(angle) * 0.026, 0.052, Math.sin(angle) * 0.026], [1.35, 0, angle]))
  }
  ramen.add(
    // Half a boiled egg, a fish cake and a sheet of nori: what makes the bowl readable from across the room.
    part(new THREE.SphereGeometry(0.017, 20, 14), toon(FX.white), [0.03, 0.054, 0.026]),
    part(new THREE.SphereGeometry(0.0085, 14, 10), toon(FX.gold), [0.03, 0.066, 0.031]),
    part(cylinder(0.015, 0.015, 0.006), toon(FX.white), [-0.03, 0.06, 0.03], [0.5, 0, 0]),
    part(new THREE.TorusGeometry(0.007, 0.002, 6, 18, 5), toon(FX.pink), [-0.03, 0.063, 0.032], [-1.07, 0, 0]),
    part(box(0.036, 0.05, 0.002), toon(FX.leafDeep), [-0.004, 0.078, -0.048], [-0.25, 0.1, 0.06]),
  )
  return ramen
}

const TIPS = 0.15
export function buildChopsticks(): THREE.Group {
  const sticks = group(
    part(cylinder(0.0034, 0.0018, 0.24, 10), toon(FX.wood), [0.006, -0.03, 0], [0, 0, -0.03]),
    part(cylinder(0.0034, 0.0018, 0.24, 10), toon(FX.wood), [-0.006, -0.03, 0], [0, 0, 0.03]),
  )
  const noodles = group()
  noodles.name = 'noodles'
  for (let i = 0; i < 6; i++) {
    const [x, z] = [(i - 2.5) * 0.0042, (i % 2) * 0.005]
    const strand = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0, z),
      new THREE.Vector3(x + 0.003, -0.35, z),
      new THREE.Vector3(x - 0.003, -0.7, z),
      new THREE.Vector3(x + 0.002, -1, z),
    ])
    noodles.add(part(new THREE.TubeGeometry(strand, 14, 0.0024, 6), toon(FX.seed)))
  }
  noodles.position.y = -TIPS
  sticks.add(noodles)
  return sticks
}

/** 0 tips in the bowl … 1 tips at her lips; the arm goes there on the same keys. */
const LIFT: Keyframes = [
  [0.24, 0],
  [0.36, 1],
  [0.48, 1],
  [0.58, 0],
  [0.6, 0],
  [0.7, 1],
]
/** Metres of noodle hanging from the tips: out of the broth, then up into her mouth. */
const HANGING: Keyframes = [
  [0.24, 0.02],
  [0.35, 0.12],
  [0.47, 0.004],
  [0.58, 0.004],
  [0.6, 0.02],
  [0.68, 0.12],
  [0.77, 0.004],
]
export function liftNoodles(root: THREE.Object3D, { progress }: PropClock): void {
  const up = sampleKeys(LIFT, progress)
  aim.set(0.55 - 0.05 * up, -0.75 + 1.2 * up, 0.1 - 0.85 * up).normalize()
  root.quaternion.setFromUnitVectors(DOWN, aim)
  const noodles = root.getObjectByName('noodles')
  // Whatever the chopsticks do, noodles hang straight down.
  noodles?.quaternion.copy(root.quaternion).invert()
  noodles?.scale.set(1, sampleKeys(HANGING, progress), 1)
}

export function buildIceCream(): THREE.Group {
  const scoop = (color: string, y: number, radius: number, name = '') => {
    const ball = group(
      part(new THREE.SphereGeometry(radius, 26, 20), toon(color)),
      part(
        new THREE.TorusGeometry(radius * 0.86, radius * 0.2, 8, 26),
        toon(color),
        [0, -radius * 0.5, 0],
        [1.57, 0, 0],
      ),
    )
    ball.position.y = y
    ball.name = name
    return ball
  }
  const top = scoop(FX.pink, 0.114, 0.031, 'top')
  top.add(part(new THREE.SphereGeometry(0.0095, 14, 10), toon(FX.cherry), [0.004, 0.036, 0]))
  for (let i = 0; i < 12; i++) {
    const [turn, high] = [i * 2.4, 0.35 + (i % 4) * 0.16]
    const flat = Math.sqrt(1 - high * high) * 0.0315
    const sprinkle = part(new THREE.CapsuleGeometry(0.0013, 0.006, 4, 6), toon(PARTY_COLORS[i % 6]))
    sprinkle.position.set(Math.cos(turn) * flat, high * 0.0315, Math.sin(turn) * flat)
    sprinkle.rotation.set(turn, i, 0)
    top.add(sprinkle)
  }
  const cone = group(part(cylinder(0.031, 0.004, 0.125, 28), toon(FX.crust), [0, 0, 0]))
  for (let i = 0; i < 4; i++) {
    const y = 0.045 - i * 0.026
    const radius = 0.0178 + (y / 0.125) * 0.027
    cone.add(part(new THREE.TorusGeometry(radius + 0.0004, 0.0012, 6, 28), toon(FX.wood), [0, y, 0], [1.35, i, 0]))
  }
  return group(cone, scoop(FX.mint, 0.074, 0.033), top)
}

/** Every lick takes a little off the top scoop. */
export function lickScoop(root: THREE.Object3D, { progress }: PropClock): void {
  const eaten = stretch(progress, 0.4, 0.75)
  root.getObjectByName('top')?.scale.set(1 - eaten * 0.1, 1 - eaten * 0.22, 1 - eaten * 0.1)
}

const CANDLES = 5
export function buildBirthdayCake(): THREE.Group {
  const cake = group(
    part(cylinder(0.1, 0.092, 0.006, 40), toon(FX.white), [0, 0.003, 0]),
    part(cylinder(0.08, 0.08, 0.03, 40), toon(FX.crust), [0, 0.021, 0]),
    part(cylinder(0.082, 0.082, 0.008, 40), toon(FX.pink), [0, 0.038, 0]),
    part(cylinder(0.08, 0.08, 0.026, 40), toon(FX.crust), [0, 0.055, 0]),
    part(cylinder(0.083, 0.083, 0.016, 40), toon(FX.cream), [0, 0.074, 0]),
  )
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2
    const [x, z] = [Math.cos(angle) * 0.068, Math.sin(angle) * 0.068]
    const drip = part(new THREE.CapsuleGeometry(0.0085, 0.008 + (i % 3) * 0.006, 6, 12), toon(FX.cream))
    drip.position.set(Math.cos(angle) * 0.077, 0.064 - (i % 3) * 0.003, Math.sin(angle) * 0.077)
    cake.add(drip, part(new THREE.SphereGeometry(0.0115, 14, 10), toon(i % 2 ? FX.rose : FX.cream), [x, 0.087, z]))
  }
  for (let i = 0; i < CANDLES; i++) {
    const angle = (i / CANDLES) * Math.PI * 2 + 0.3
    const flame = part(new THREE.SphereGeometry(0.0065, 12, 10), glow(FX.gold), [0, 0.03, 0])
    flame.scale.y = 1.9
    flame.name = 'flame'
    const candle = group(part(cylinder(0.0038, 0.0038, 0.042, 12), toon(PARTY_COLORS[i])), flame)
    candle.position.set(Math.cos(angle) * 0.036, 0.1, Math.sin(angle) * 0.036)
    cake.add(candle)
  }
  return cake
}

/** They dance until she blows, then go out one after the other. */
export function burnCandles(root: THREE.Object3D, { progress, time }: PropClock): void {
  let i = 0
  root.traverse((child) => {
    if (child.name !== 'flame') return
    const out = stretch(progress, 0.52 + i * 0.012, 0.55 + i * 0.012)
    const flicker = 1 + Math.sin(time * 17 + i * 2) * 0.14
    child.visible = out < 1
    child.scale.set(1 - out, 1.9 * flicker * (1 - out), 1 - out)
    child.position.z = -0.012 * stretch(progress, 0.48, 0.53) - 0.004 * Math.sin(time * 9 + i)
    i++
  })
}

const RIND = 0.1
const bitePath = (radius: number, bites: number): THREE.Shape => {
  const shape = new THREE.Shape()
  shape.moveTo(radius, 0)
  // The flat side is up; each bite is a scallop out of the middle of it.
  if (bites > 1) shape.lineTo(0.052, 0).absarc(0.03, 0, 0.022, 0, Math.PI, true)
  if (bites > 0) shape.lineTo(0.004, 0).absarc(-0.02, 0, 0.024, 0, Math.PI, true)
  shape.lineTo(-radius, 0)
  shape.absarc(0, 0, radius, Math.PI, Math.PI * 2, false)
  return shape
}
const slab = (shape: THREE.Shape, depth: number) =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -depth / 2)

export function buildWatermelon(): THREE.Group {
  const slice = group()
  for (let bites = 0; bites < 3; bites++) {
    slice.add(
      group(
        part(slab(bitePath(RIND * 0.86, bites), 0.026), toon(FX.tomatoPulp)),
        part(slab(bitePath(RIND * 0.92, bites), 0.0235), toon(FX.cream)),
        part(slab(bitePath(RIND, bites), 0.022), toon(FX.leaf)),
      ),
    )
  }
  for (const [x, y] of [
    [-0.055, -0.022],
    [-0.028, -0.046],
    [0, -0.034],
    [0.03, -0.05],
    [0.056, -0.024],
    [0.004, -0.066],
  ] as const) {
    for (const side of [1, -1]) {
      const seed = part(new THREE.SphereGeometry(0.0042, 10, 8), toon(FX.ink), [x, y, side * 0.0132])
      seed.scale.set(0.7, 1.2, 0.4)
      slice.add(seed)
    }
  }
  return slice
}

export function biteMelon(root: THREE.Object3D, { progress }: PropClock): void {
  const bites = progress < 0.35 ? 0 : progress < 0.47 ? 1 : 2
  for (let i = 0; i < 3; i++) root.children[i].visible = i === bites
}

/** Flat on the hand, the tip toward -Z. */
export function buildPizza(): THREE.Group {
  const wedge = (length: number, half: number) => {
    const shape = new THREE.Shape()
    shape.moveTo(0, length)
    shape.lineTo(-half, 0)
    shape.quadraticCurveTo(0, -half * 0.35, half, 0)
    shape.closePath()
    return shape
  }
  const lying = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.PI / 2)
  const extrude = (shape: THREE.Shape, depth: number) =>
    lying(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }))
  const pizza = group(
    part(extrude(wedge(0.17, 0.062), 0.007), toon(FX.crust)),
    part(extrude(wedge(0.158, 0.056), 0.004), toon(FX.seed), [0, 0.0055, -0.004]),
    part(new THREE.CapsuleGeometry(0.0115, 0.108, 8, 16), toon(FX.crust), [0, 0.006, 0.008], [0, 0, Math.PI / 2]),
  )
  for (const [x, z] of [
    [-0.022, -0.03],
    [0.022, -0.05],
    [-0.006, -0.082],
    [0.004, -0.118],
  ] as const) {
    pizza.add(part(cylinder(0.0135, 0.0135, 0.004, 20), toon(FX.cherry), [x, 0.0105, z]))
  }
  pizza.add(
    part(new THREE.SphereGeometry(0.008, 10, 8), toon(FX.leaf), [0.026, 0.011, -0.022]),
    part(new THREE.SphereGeometry(0.007, 10, 8), toon(FX.leaf), [-0.02, 0.011, -0.062]),
  )
  return pizza
}

/** From her lips to the tip of the slice she pulled away (m). */
const PULL = new THREE.Vector3(-0.053, -0.086, 0.195)
export function buildCheese(): THREE.Group {
  const cheese = group()
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.008
    const sag = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0, 0),
      new THREE.Vector3(x * 0.6 + PULL.x * 0.5, PULL.y * 0.5 - 0.02 - (i % 2) * 0.012, PULL.z * 0.5),
      new THREE.Vector3(x + PULL.x, PULL.y, PULL.z),
    ])
    cheese.add(part(new THREE.TubeGeometry(sag, 16, 0.0022, 6), bothSides(toon(FX.seed))))
  }
  return cheese
}

/** It stretches with the pull and snaps back to her. */
export function stretchCheese(root: THREE.Object3D, { progress }: PropClock): void {
  const pulled = stretch(progress, 0.44, 0.58) * (1 - stretch(progress, 0.66, 0.7))
  root.visible = pulled > 0.02
  root.scale.setScalar(Math.max(0.01, pulled))
}
