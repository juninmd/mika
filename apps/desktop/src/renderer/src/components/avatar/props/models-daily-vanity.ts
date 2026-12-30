/** Getting pretty: comb, mirror, dryer, lipstick and perfume. Origin of each model: where the fist closes. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { ball, named, rod, softBox, tube } from './models-daily-kit'
import { box, cylinder, glow, group, heartShape, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

const FLAT = [Math.PI / 2, 0, 0] as const

/** Wide-toothed; the teeth point where the palm looks. */
export function buildComb(): THREE.Group {
  const teeth = Array.from({ length: 13 }, (_, i) =>
    part(new THREE.ConeGeometry(0.0032, 0.034, 6), toon(FX.pink), [0, 0.03 + i * 0.0092, 0.022], FLAT),
  )
  return group(
    softBox(0.009, 0.075, 0.018, 0.004, FX.rose, [0, -0.012, 0]),
    softBox(0.009, 0.13, 0.015, 0.004, FX.rose, [0, 0.085, 0.001]),
    ...teeth,
  )
}

export function buildHandMirror(): THREE.Group {
  const glassAt = 0.112
  return group(
    rod([0, -0.05, 0], [0, 0.05, 0], 0.009, FX.violet, 0.007),
    ball(0.012, FX.gold, [0, -0.052, 0]),
    part(cylinder(0.066, 0.066, 0.012, 40), toon(FX.violet), [0, glassAt, 0], FLAT),
    part(new THREE.TorusGeometry(0.063, 0.006, 10, 44), toon(FX.gold), [0, glassAt, 0]),
    part(new THREE.CircleGeometry(0.057, 40), toon(FX.waterLight), [0, glassAt, 0.0072]),
    part(new THREE.ShapeGeometry(heartShape(0.02)), toon(FX.pink), [0, glassAt, -0.0072], [0, Math.PI, 0]),
  )
}

/** How far the nozzle is from the fist, out along the fingers (-X). */
export const NOZZLE = -0.115
export function buildHairDryer(): THREE.Group {
  const barrel = turned([
    [0, 0.07],
    [0.03, 0.062],
    [0.041, 0.035],
    [0.04, 0],
    [0.031, -0.07],
    [0.029, -0.115],
    [0.024, -0.115],
    [0.022, -0.09],
    [0, -0.09],
  ])
  const vents = [-0.016, 0, 0.016].map((y) => part(box(0.002, 0.005, 0.034), toon(FX.ink), [0.0705, 0.078 + y, 0]))
  return group(
    softBox(0.027, 0.105, 0.03, 0.01, FX.mint, [0, -0.012, 0]),
    part(box(0.012, 0.02, 0.004), toon(FX.rose), [0, 0.012, 0.016]),
    part(barrel, toon(FX.mint), [0, 0.078, 0], [0, 0, -Math.PI / 2]),
    part(cylinder(0.0315, 0.0315, 0.012, 28), toon(FX.white), [-0.058, 0.078, 0], [0, 0, Math.PI / 2]),
    part(new THREE.CircleGeometry(0.023, 24), glow(FX.orange, 0.7), [NOZZLE + 0.012, 0.078, 0], [0, -Math.PI / 2, 0]),
    ...vents,
    tube(
      [
        [0, -0.062, 0],
        [0.01, -0.12, 0.005],
        [0.05, -0.19, 0.01],
        [0.04, -0.3, 0],
      ],
      0.0036,
      FX.ink,
    ),
  )
}
export function humDryer(root: THREE.Object3D, { time }: PropClock): void {
  root.rotation.z += Math.sin(time * 90) * 0.006
}

/** Metres from the fist to the tip of the lipstick. */
export const LIPSTICK_TIP = 0.076
export function buildLipstick(): THREE.Group {
  const bullet = turned([
    [0, 0.076],
    [0.0065, 0.071],
    [0.0085, 0.06],
    [0.0085, 0.03],
  ])
  const material = toon(FX.lipstick)
  material.side = THREE.DoubleSide
  return group(
    part(cylinder(0.0125, 0.0125, 0.052, 26), toon(FX.ink), [0, -0.01, 0]),
    part(cylinder(0.0128, 0.0128, 0.006, 26), toon(FX.gold), [0, 0.004, 0]),
    part(cylinder(0.0102, 0.0102, 0.02, 26), toon(FX.gold), [0, 0.026, 0]),
    named('bullet', part(bullet, material)),
  )
}
export function twistLipstick(root: THREE.Object3D, { progress }: PropClock): void {
  const bullet = root.getObjectByName('bullet')
  if (bullet) bullet.position.y = -0.032 * (1 - stretch(progress, 0.2, 0.31) * (1 - stretch(progress, 0.62, 0.72)))
}

/** Open compact: powder below, mirror above, seen by her. */
export function buildCompact(): THREE.Group {
  const disc = (color: string, radius: number, depth: number) =>
    part(cylinder(radius, radius, depth, 40), toon(color), [0, 0, 0], FLAT)
  const lid = group(disc(FX.rose, 0.043, 0.007), disc(FX.gold, 0.0385, 0.0085), disc(FX.waterLight, 0.036, 0.0095))
  lid.position.set(0, 0.066, 0.006)
  lid.rotation.x = 0.16
  const base = group(disc(FX.rose, 0.043, 0.009), disc(FX.gold, 0.0385, 0.0105), disc(FX.label, 0.034, 0.0115))
  base.position.set(0, -0.012, 0.03)
  base.rotation.x = -1.15
  return group(lid, base, rod([-0.018, 0.025, 0.012], [0.018, 0.025, 0.012], 0.0045, FX.gold))
}

/** The atomiser looks out along the fingers (-X). */
export const ATOMISER = [-0.024, 0.066, 0] as const
export function buildPerfume(): THREE.Group {
  const glass = toon(FX.label, 0.72)
  const facets = part(new THREE.IcosahedronGeometry(0.041, 1), glass, [0, 0.004, 0])
  facets.scale.set(1, 1.05, 0.7)
  const scent = part(new THREE.IcosahedronGeometry(0.034, 1), toon(FX.violet, 0.85), [0, -0.004, 0])
  scent.scale.set(1, 0.8, 0.66)
  return group(
    facets,
    scent,
    part(cylinder(0.012, 0.014, 0.014, 24), toon(FX.gold), [0, 0.05, 0]),
    named(
      'pump',
      group(
        part(cylinder(0.0095, 0.0095, 0.022, 24), toon(FX.gold), [0, 0.066, 0]),
        ball(0.0035, FX.ink, [-0.009, 0.066, 0]),
      ),
    ),
    part(new THREE.ShapeGeometry(heartShape(0.011)), toon(FX.gold), [0, 0.006, 0.0305]),
  )
}
/** Every press of the pump: two on her neck, one in the air. */
export const SPRITZ = [0.35, 0.42, 0.57] as const
export function pressPump(root: THREE.Object3D, { progress }: PropClock): void {
  const pump = root.getObjectByName('pump')
  if (pump) pump.position.y = -0.008 * SPRITZ.reduce((sum, at) => sum + bell((progress - at + 0.025) / 0.05), 0)
}
