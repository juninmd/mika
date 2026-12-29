/** A chibi fighter around her, above the clouds. It stands on the floor she stands on; the helmet is on her head. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { type Keyframes, sampleKeys } from '../vrm-keyframes'
import { ball, named, rod, slab, softBox } from './models-daily-kit'
import { cylinder, glow, group, part, starShape, toon, turned, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const star = (size: number, color: string) => part(new THREE.ShapeGeometry(starShape(size, size * 0.42)), toon(color))

function missile(x: number, z: number): THREE.Group {
  const rocket = group(
    part(cylinder(0.02, 0.02, 0.26, 18), toon(FX.white), [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.ConeGeometry(0.02, 0.055, 18), toon(FX.rose), [0, 0, 0.157], [Math.PI / 2, 0, 0]),
    softBox(0.075, 0.005, 0.05, 0.002, FX.steelDeep, [0, 0, -0.1]),
    softBox(0.005, 0.075, 0.05, 0.002, FX.steelDeep, [0, 0, -0.1]),
  )
  rocket.position.set(x, -0.06, z)
  return rocket
}

const BANK: Keyframes = [
  [0.41, 0],
  [0.5, 0.24],
  [0.53, 0.24],
  [0.65, -0.24],
  [0.7, -0.24],
  [0.8, 0],
]
/** The fuselage turns around this height (m). */
const AXIS = 0.8

export function buildFighter(): THREE.Group {
  const grey = toon(FX.steel)
  const hull = part(
    turnedSmooth([
      [0.13, -0.62],
      [0.2, -0.4],
      [0.225, -0.05],
      [0.2, 0.18],
      [0.13, 0.42],
      [0.05, 0.62],
      [0, 0.72],
    ]),
    grey,
    [0, 0, 0.12],
    [Math.PI / 2, 0, 0],
  )
  const nose = part(
    turned([
      [0.062, 0.6],
      [0.026, 0.68],
      [0, 0.735],
    ]),
    toon(FX.rose),
    [0, 0, 0.125],
    [Math.PI / 2, 0, 0],
  )
  const wings = [1, -1].flatMap((side) => {
    const wing = slab(
      [
        [side * 0.14, 0.22],
        [side * 0.6, -0.2],
        [side * 0.62, -0.36],
        [side * 0.14, -0.4],
      ],
      0.03,
      toon(FX.steel),
      0.008,
    )
    // Drawn seen from above (x, z), then laid flat.
    wing.rotation.x = Math.PI / 2
    const badge = star(0.05, FX.rose)
    badge.position.set(side * 0.38, 0.02, -0.12)
    badge.rotation.x = -1.1
    const fin = slab(
      [
        [-0.42, 0],
        [-0.16, 0],
        [-0.34, 0.34],
        [-0.46, 0.34],
      ],
      0.022,
      toon(FX.steelDeep),
      0.006,
    )
    fin.rotation.set(0, -Math.PI / 2, 0)
    const tail = group(fin, rodTip(side))
    tail.position.set(side * 0.17, 0.1, 0)
    tail.rotation.z = -side * 0.3
    return [
      wing,
      badge,
      tail,
      missile(side * 0.34, 0.02),
      missile(side * 0.5, -0.1),
      named('light', ball(0.017, side > 0 ? FX.mint : FX.rose, [side * 0.61, 0, -0.27])),
    ]
  })
  const intakes = [1, -1].map((side) => softBox(0.1, 0.13, 0.26, 0.03, FX.steelDeep, [side * 0.22, -0.02, 0.1]))
  const cockpit = part(
    new THREE.TorusGeometry(0.2, 0.022, 12, 44),
    toon(FX.ink),
    [0.02, 0.185, 0.1],
    [Math.PI / 2, 0, 0],
  )
  cockpit.scale.set(1, 1.35, 1)
  const glass = part(
    new THREE.SphereGeometry(0.22, 28, 12, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.3, Math.PI * 0.2),
    toon(FX.sky, 0.3),
    [0.02, 0.17, 0.19],
  )
  glass.scale.set(1, 1, 0.9)
  const eyes = [1, -1].flatMap((side) => [
    ball(0.03, FX.white, [side * 0.09, 0.055, 0.61], [1, 0.75, 0.5]),
    ball(0.015, FX.ink, [side * 0.09, 0.05, 0.628], [1, 1, 0.5]),
  ])
  const grin = part(
    new THREE.TorusGeometry(0.055, 0.007, 8, 24, Math.PI),
    toon(FX.ink),
    [0, -0.02, 0.69],
    [0.2, 0, Math.PI],
  )
  const jet = named('jet', group(hull, nose, ...wings, ...intakes, cockpit, glass, ...eyes, grin))
  jet.position.y = AXIS
  return group(jet)
}
/** Coloured edge on top of a tail fin. */
function rodTip(side: number): THREE.Mesh {
  return rod([0, 0.345, -0.46], [0, 0.345, -0.34], 0.014, side > 0 ? FX.rose : FX.water)
}
export function flyFighter(root: THREE.Object3D, { progress, time }: PropClock): void {
  const jet = root.getObjectByName('jet')
  if (!jet) return
  jet.rotation.z = sampleKeys(BANK, progress)
  jet.position.y = AXIS + Math.sin(time * 2.4) * 0.008 + Math.sin(time * 70) * 0.0012
  for (const light of jet.children)
    if (light.name === 'light') light.scale.setScalar(Math.sin(time * 8) > 0 ? 1.5 : 0.8)
}

const CLOUDS = 19
const CLOUD_LANE = 2.4
/** A bank of clouds in front of her feet, sliding by. */
export function buildCloudBank(): THREE.Group {
  return group(
    ...Array.from({ length: CLOUDS }, (_, i) =>
      ball(
        0.12 + ((i * 7) % 5) * 0.02,
        i % 3 ? FX.white : FX.waterLight,
        [0, 0.08 + ((i * 5) % 4) * 0.06, 0.42 + (i % 3) * 0.12],
        [1.25, 0.82, 0.8],
      ),
    ),
  )
}
export function driftClouds(root: THREE.Object3D, { progress, time }: PropClock): void {
  const lean = sampleKeys(BANK, progress)
  root.children.forEach((cloud, i) => {
    const lane = ((i / CLOUDS) * CLOUD_LANE + time * (0.16 + (i % 3) * 0.07)) % CLOUD_LANE
    cloud.position.x = lane - CLOUD_LANE / 2
    root.rotation.z = -lean * 0.3
  })
}

/** Flight stick with a trigger. */
export function buildFlightStick(): THREE.Group {
  return group(
    softBox(0.03, 0.11, 0.034, 0.012, FX.ink, [0, 0.01, 0]),
    ball(0.009, FX.rose, [0, 0.07, 0]),
    rod([0, -0.05, 0], [0, -0.13, 0], 0.01, FX.steelDeep),
  )
}
export function buildThrottle(): THREE.Group {
  return group(
    rod([-0.03, 0.02, 0], [0.03, 0.02, 0], 0.017, FX.ink),
    rod([0, 0.02, 0], [0, -0.12, 0], 0.011, FX.steelDeep),
    ball(0.008, FX.lemon, [0.032, 0.03, 0]),
  )
}

/** Open-face helmet with the visor up; its middle is the middle of her skull. */
export function buildHelmet(): THREE.Group {
  const [radius, front] = [0.152, Math.PI / 2]
  const shell = toon(FX.white)
  shell.side = THREE.DoubleSide
  const dome = part(new THREE.SphereGeometry(radius, 40, 16, 0, Math.PI * 2, 0, 1.12), shell)
  const back = part(new THREE.SphereGeometry(radius, 40, 16, front + 1.05, Math.PI * 2 - 2.1, 1.1, 0.75), shell)
  const stripe = part(new THREE.SphereGeometry(radius + 0.0015, 12, 16, front - 0.13, 0.26, 0, 1.1), toon(FX.rose))
  const visor = part(
    new THREE.SphereGeometry(radius + 0.006, 36, 10, front - 1.05, 2.1, 0.72, 0.42),
    toon(FX.waterDeep, 0.82),
  )
  const rim = part(
    new THREE.TorusGeometry(radius * Math.sin(1.12), 0.006, 8, 44, 2.1),
    toon(FX.ink),
    [0, radius * Math.cos(1.12), 0],
    [Math.PI / 2, 0, front - 1.05],
  )
  const badge = star(0.024, FX.gold)
  badge.position.set(-0.142, 0.07, 0.045)
  badge.rotation.y = -1.25
  const light = part(new THREE.SphereGeometry(0.008, 12, 8), glow(FX.mint, 0.9), [0.15, 0.02, 0])
  const helmet = group(dome, back, stripe, visor, rim, badge, light)
  helmet.position.set(0, 0.112, -0.012)
  helmet.scale.set(1, 1.02, 1.06)
  return group(helmet)
}
