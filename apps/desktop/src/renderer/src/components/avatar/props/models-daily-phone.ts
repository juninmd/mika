/** Phone, delivery and shopping. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, easePose } from '../vrm-keyframes'
import { ball, named, rod, roundRect, slab, softBox, tube } from './models-daily-kit'
import { cylinder, glow, group, heartShape, part, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

const FLAT = [Math.PI / 2, 0, 0] as const

/** The screen looks where the palm looks; the back, with its camera and a heart, faces the other way. */
export function buildPhone(): THREE.Group {
  const lens = [0.052, 0.036].map((y) =>
    part(cylinder(0.0062, 0.0062, 0.004, 18), toon(FX.ink), [0.02, y + 0.03, -0.0065], FLAT),
  )
  const flash = named(
    'flash',
    part(new THREE.CircleGeometry(0.004, 14), glow(FX.flameCore, 0.9), [0.006, 0.074, -0.0062], [0, Math.PI, 0]),
  )
  return group(
    slab(roundRect(0.074, 0.15, 0.012), 0.0095, toon(FX.pink), 0.003).translateY(0.03),
    part(new THREE.PlaneGeometry(0.066, 0.136), glow(FX.waterLight, 0.85), [0, 0.03, 0.0052]),
    softBox(0.034, 0.042, 0.004, 0.0018, FX.label, [0.014, 0.075, -0.0048]),
    ...lens,
    flash,
    part(new THREE.ShapeGeometry(heartShape(0.016)), toon(FX.white), [0, 0.018, -0.0052], [0, Math.PI, 0]),
  )
}

/** Each photo of the selfie. */
export const SELFIES = [0.36, 0.55, 0.74] as const
/** Her face is lit for a moment by the flash. */
export function fireFlash(root: THREE.Object3D, { progress }: PropClock): void {
  const flash = root.getObjectByName('flash')
  if (flash) flash.scale.setScalar(1 + 5 * SELFIES.reduce((sum, at) => sum + bell((progress - at + 0.02) / 0.04), 0))
}

/** Kraft bag with a smile; warm noodles and a pair of chopsticks stick out. */
export function buildDeliveryBag(): THREE.Group {
  const [w, h, d] = [0.23, 0.24, 0.13]
  const front = d / 2 + 0.003
  const eyes = [-0.03, 0.03].map((x) => ball(0.0075, FX.ink, [x, 0.03, front], [1, 1.3, 0.3]))
  const smile = part(
    new THREE.TorusGeometry(0.032, 0.0042, 8, 26, Math.PI),
    toon(FX.ink),
    [0, 0.018, front],
    [0, 0, Math.PI],
  )
  const cheeks = [-0.056, 0.056].map((x) => ball(0.011, FX.pink, [x, 0.012, front], [1, 0.7, 0.2]))
  return group(
    softBox(w, h, d, 0.008, FX.dough, [0, 0, 0]),
    softBox(w + 0.006, 0.026, d + 0.006, 0.006, FX.crust, [0, h / 2 - 0.02, 0]),
    softBox(w + 0.006, 0.03, d + 0.006, 0.006, FX.rose, [0, -h / 2 + 0.034, 0]),
    softBox(0.09, 0.07, 0.07, 0.006, FX.white, [-0.045, h / 2 + 0.02, 0]),
    ball(0.034, FX.leaf, [0.06, h / 2 + 0.01, 0], [1.2, 0.8, 1]),
    rod([-0.03, h / 2, 0.01], [0.012, h / 2 + 0.13, 0.01], 0.0034, FX.wood),
    rod([-0.045, h / 2, 0.01], [-0.012, h / 2 + 0.135, 0.01], 0.0034, FX.wood),
    ...eyes,
    smile,
    ...cheeks,
  )
}

/** A little drone that brings the order down to her. */
export function buildDrone(): THREE.Group {
  const arms = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].flatMap(([x, z]) => [
    rod([0, 0, 0], [x * 0.13, 0.012, z * 0.08], 0.008, FX.ink),
    part(cylinder(0.009, 0.009, 0.026, 12), toon(FX.steelDeep), [x * 0.13, 0.022, z * 0.08]),
    named('rotor', part(cylinder(0.058, 0.058, 0.002, 26), toon(FX.waterLight, 0.45), [x * 0.13, 0.036, z * 0.08])),
    named('blade', softBox(0.112, 0.003, 0.01, 0.001, FX.steel, [x * 0.13, 0.037, z * 0.08])),
  ])
  return group(
    ball(0.055, FX.water, [0, 0, 0], [1.2, 0.7, 1]),
    ball(0.02, FX.ink, [0, -0.004, 0.05]),
    ball(0.0075, FX.sky, [0.006, 0.002, 0.066]),
    ball(0.0065, FX.rose, [0, 0.04, 0]),
    rod([-0.05, -0.02, 0], [-0.05, -0.085, 0], 0.004, FX.ink),
    rod([0.05, -0.02, 0], [0.05, -0.085, 0], 0.004, FX.ink),
    ...arms,
  )
}

/** The drone has the bag in her hands at `lands` and is off again. */
export const DELIVERY = { comes: 0.4, lands: 0.59, leaves: 0.63 } as const
const FROM = new THREE.Vector3(0.62, 0.72, -0.12)
/** Down the sky toward her hands: 1 far away, 0 there. */
const farFrom = (progress: number): number =>
  1 - easePose((progress - DELIVERY.comes) / (DELIVERY.lands - DELIVERY.comes))
export function bringBag(root: THREE.Object3D, { progress, time }: PropClock): void {
  const far = farFrom(progress)
  root.position.addScaledVector(FROM, far)
  root.rotation.z = Math.sin(time * 7) * 0.07 * far
}
export function flyDrone(root: THREE.Object3D, clock: PropClock): void {
  const { progress, time } = clock
  const away = stretch(progress, DELIVERY.leaves, DELIVERY.leaves + 0.2)
  root.position.addScaledVector(FROM, farFrom(progress) + away * away * 1.6)
  root.position.y += 0.31 + Math.sin(time * 5) * 0.008
  root.rotation.z = -0.22 * Math.sin(Math.min(1, farFrom(progress)) * Math.PI) - away * 0.2
  for (const blade of root.children) if (blade.name === 'blade') blade.rotation.y = time * 47
}

function shoppingBag(color: string, trim: string, size: number): THREE.Group {
  const [w, h, d] = [0.17 * size, 0.2 * size, 0.08 * size]
  const top = -0.075
  const handle = (z: number) =>
    tube(
      [
        [-w * 0.26, top - 0.01, z],
        [-w * 0.2, -0.02, z * 0.4],
        [0, 0, 0],
        [w * 0.2, -0.02, z * 0.4],
        [w * 0.26, top - 0.01, z],
      ],
      0.0032,
      trim,
    )
  return group(
    softBox(w, h, d, 0.005, color, [0, top - h / 2, 0]),
    softBox(w + 0.002, 0.022, d + 0.002, 0.004, trim, [0, top - 0.02, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.034 * size)), toon(trim), [0, top - h * 0.55, d / 2 + 0.0015]),
    ball(0.024, FX.white, [-w * 0.2, top + 0.008, 0], [1.4, 0.8, 0.9]),
    ball(0.024, FX.label, [w * 0.18, top + 0.006, 0], [1.4, 0.8, 0.9]),
    handle(d / 2),
    handle(-d / 2),
  )
}
export function buildRightBags(): THREE.Group {
  const small = shoppingBag(FX.mint, FX.white, 0.8)
  small.position.set(-0.05, 0, 0.055)
  small.rotation.y = 0.35
  return group(shoppingBag(FX.rose, FX.white, 1.1), small)
}
export function buildLeftBags(): THREE.Group {
  const small = shoppingBag(FX.lemon, FX.rose, 0.8)
  small.position.set(0.05, 0, 0.055)
  small.rotation.y = -0.35
  return group(shoppingBag(FX.violet, FX.white, 1.1), small)
}
const DOWN = new THREE.Vector3(0, -1, 0)
const hang = new THREE.Vector3()
/** They hang, swing with her step, and fly out while she spins. */
export function swingBags(root: THREE.Object3D, { progress, time }: PropClock): void {
  const out = stretch(progress, 0.4, 0.48) * (1 - stretch(progress, 0.58, 0.68))
  hang
    .set(root.position.x, 0, root.position.z)
    .normalize()
    .multiplyScalar(0.85 * out)
  hang.x += Math.sin(time * 5.2) * 0.13
  hang.z += Math.sin(time * 4.1) * 0.08
  root.quaternion.setFromUnitVectors(DOWN, hang.add(DOWN).normalize())
}
