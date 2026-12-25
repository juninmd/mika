/** Cups. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { cylinder, group, heartShape, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildCocoa(): THREE.Group {
  const wall = turned([
    [0, -0.045],
    [0.036, -0.045],
    [0.039, -0.04],
    [0.042, 0.045],
    [0.038, 0.045],
    [0.036, 0.034],
    [0, 0.034],
  ])
  const cocoa = group(
    part(wall, toon(FX.rose)),
    part(cylinder(0.0425, 0.0415, 0.012, 32), toon(FX.white), [0, -0.022, 0]),
    part(new THREE.CircleGeometry(0.037, 28), toon(FX.wood), [0, 0.036, 0], [-Math.PI / 2, 0, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.014)), toon(FX.white), [0, 0.012, 0.0422]),
  )
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.4
    const reach = i ? 0.02 : 0
    cocoa.add(
      part(
        cylinder(0.0088, 0.0088, 0.012, 16),
        toon(i % 2 ? FX.label : FX.white),
        [Math.cos(angle) * reach, 0.041, Math.sin(angle) * reach],
        [0.4 * (i % 2), 0, 0.3],
      ),
    )
  }
  return cocoa
}

/** The cup leans toward her on each sip. */
export function sipCocoa(root: THREE.Object3D, { progress }: PropClock): void {
  root.rotateX(-0.6 * stretch(progress, 0.46, 0.53) * (1 - stretch(progress, 0.68, 0.75)))
}

const PEARLS = 16
const STRAW = 0.21
/** From the grip to the end she drinks from. */
export const STRAW_TIP = 0.178
export function buildBoba(): THREE.Group {
  const cup = part(cylinder(0.035, 0.026, 0.115, 32), toon(FX.white, 0.32), [0, 0.012, 0])
  const boba = group(
    part(cylinder(0.0325, 0.0245, 0.1, 32), toon(FX.creamShade), [0, 0.006, 0]),
    cup,
    part(cylinder(0.0365, 0.0365, 0.007, 32), toon(FX.pink), [0, 0.072, 0]),
    part(new THREE.SphereGeometry(0.034, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(FX.white, 0.3), [0, 0.074, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.012)), toon(FX.pink), [0, 0.022, 0.0335], [-0.08, 0, 0]),
  )
  for (let i = 0; i < PEARLS; i++) {
    const angle = i * 2.4
    const reach = 0.0265 - (i % 4) * 0.001
    boba.add(
      part(new THREE.SphereGeometry(0.0062, 12, 8), toon(FX.soot), [
        Math.cos(angle) * reach,
        -0.036 + (i % 3) * 0.0105,
        Math.sin(angle) * reach,
      ]),
    )
  }
  const straw = group(part(cylinder(0.0062, 0.0062, STRAW, 14), toon(FX.violet, 0.72), [0, STRAW / 2, 0]))
  for (let i = 0; i < 3; i++) {
    const pearl = part(new THREE.SphereGeometry(0.0054, 12, 8), toon(FX.soot))
    pearl.name = 'pearl'
    straw.add(pearl)
  }
  straw.position.set(0, STRAW_TIP - STRAW, 0)
  return group(boba, straw)
}

/** Pearls climb the straw while she drinks. */
export function sipBoba(root: THREE.Object3D, { progress, time }: PropClock): void {
  const drinking = progress > 0.5 && progress < 0.76
  let i = 0
  root.traverse((child) => {
    if (child.name !== 'pearl') return
    const climb = (time * 0.9 + i / 3) % 1
    child.visible = drinking
    child.position.y = 0.05 + climb * (STRAW - 0.06)
    i++
  })
}

/** The can hangs from its handle, the spout toward her left hand. */
export function buildWateringCan(): THREE.Group {
  return group(
    part(cylinder(0.034, 0.04, 0.07, 28), toon(FX.mint), [0.03, -0.055, 0]),
    part(cylinder(0.035, 0.035, 0.006, 28), toon(FX.white), [0.03, -0.021, 0]),
    part(new THREE.TorusGeometry(0.034, 0.0052, 8, 24, Math.PI), toon(FX.white), [0.03, -0.022, 0]),
    part(cylinder(0.0055, 0.0095, 0.1, 14), toon(FX.mint), [0.1, -0.035, 0], [0, 0, -0.95]),
    part(cylinder(0.017, 0.007, 0.016, 20), toon(FX.white), [0.143, -0.004, 0], [0, 0, -0.95]),
  )
}

export function tipCan(root: THREE.Object3D, { progress }: PropClock): void {
  root.rotateZ(-0.72 * stretch(progress, 0.24, 0.32) * (1 - stretch(progress, 0.46, 0.52)))
}
