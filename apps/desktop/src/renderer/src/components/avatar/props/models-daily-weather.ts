/** Weather she can touch: the thermometer, earmuffs, the fan, a smug sun, a snowman and a doomed umbrella. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { ball, named, rod, roundRect, slab, softBox, tube } from './models-daily-kit'
import { buildUmbrella } from './models-magic'
import { cylinder, group, part, presence, stretch, toon } from './prop-kit'
import type { PropClock, Vec } from './prop-types'

const TUBE = 0.3
function buildThermometer(liquid: string, ...extras: THREE.Object3D[]): THREE.Group {
  const marks = [0, 1, 2, 3, 4].map((i) =>
    softBox(i % 2 ? 0.018 : 0.03, 0.007, 0.004, 0.0015, FX.steelDeep, [0.032, i * 0.06 - 0.08, 0.028]),
  )
  const column = named(
    'column',
    part(cylinder(0.011, 0.011, 1, 16).translate(0, 0.5, 0), toon(liquid), [0, -0.14, 0.028]),
  )
  return group(
    part(slabOf(0.12, 0.46, 0.055), toon(FX.white)),
    part(cylinder(0.016, 0.016, TUBE + 0.02, 18), toon(FX.snowShade), [0, 0.01, 0.02]),
    column,
    ball(0.042, FX.white, [0, -0.17, 0.018]),
    ball(0.034, liquid, [0, -0.17, 0.034]),
    ...marks,
    ...extras,
  )
}
const slabOf = (width: number, height: number, radius: number): THREE.BufferGeometry =>
  slab(roundRect(width, height, radius), 0.04, toon(FX.white)).geometry

const setColumn = (root: THREE.Object3D, level: number) =>
  root.getObjectByName('column')?.scale.set(1, Math.max(0.01, level * TUBE), 1)

/** Falls to the bottom and grows icicles. */
export function buildColdThermometer(): THREE.Group {
  const icicles = [-0.05, -0.02, 0.014, 0.047].map((x, i) =>
    part(
      new THREE.ConeGeometry(0.014, 0.07 + (i % 2) * 0.04, 10).rotateX(Math.PI).translate(0, -0.05, 0),
      toon(FX.waterLight),
      [x, 0, 0.026],
    ),
  )
  const ice = named('ice', group(softBox(0.15, 0.06, 0.07, 0.026, FX.snow, [0, 0.012, 0]), ...icicles))
  ice.position.y = 0.21
  return buildThermometer(FX.water, ice)
}
export function freeze(root: THREE.Object3D, { progress, time }: PropClock): void {
  setColumn(root, 0.75 - 0.68 * stretch(progress, 0.16, 0.5))
  root.getObjectByName('ice')?.scale.setScalar(Math.max(0.001, stretch(progress, 0.34, 0.52)))
  root.rotation.z = -0.08 + Math.sin(time * 46) * 0.018
}

/** Climbs until it cannot climb any more; the fan brings it back. */
export const buildHotThermometer = () => buildThermometer(FX.tomato)
export function overheat(root: THREE.Object3D, { progress, time }: PropClock): void {
  setColumn(root, 0.4 + 0.6 * stretch(progress, 0.12, 0.42) - 0.45 * stretch(progress, 0.62, 0.85))
  const boil = stretch(progress, 0.34, 0.42) * (1 - stretch(progress, 0.6, 0.68))
  root.rotation.z = -0.08 + Math.sin(time * 40) * 0.05 * boil
}

/** Origin at the head bone. */
export function buildEarmuffs(): THREE.Group {
  const pads = [1, -1].flatMap((side) => [
    ball(0.047, FX.pink, [side * 0.142, 0.075, -0.005], [0.62, 1, 1]),
    ball(0.034, FX.white, [side * 0.163, 0.075, -0.005], [0.5, 1, 1]),
  ])
  const band = part(new THREE.TorusGeometry(0.15, 0.0095, 10, 40, Math.PI), toon(FX.rose), [0, 0.09, -0.005])
  band.scale.y = 1.02
  return group(band, ...pads)
}

/** Sunglasses and a smile: it is not sorry at all. */
export function buildSun(): THREE.Group {
  const rays = named('rays', group())
  for (let i = 0; i < 12; i++) {
    const ray = part(new THREE.ConeGeometry(0.017, i % 2 ? 0.045 : 0.065, 8), toon(FX.orange))
    const angle = (i / 12) * Math.PI * 2
    ray.position.set(Math.sin(angle) * 0.125, Math.cos(angle) * 0.125, 0)
    ray.rotation.z = -angle
    rays.add(ray)
  }
  const glasses = [1, -1].map((side) => ball(0.027, FX.ink, [side * 0.034, 0.018, 0.075], [1, 0.8, 0.3]))
  const smile = tube(
    [
      [-0.032, -0.03, 0.078],
      [0, -0.048, 0.08],
      [0.032, -0.03, 0.078],
    ],
    0.005,
    FX.wood,
    16,
  )
  return group(
    rays,
    ball(0.09, FX.lemon, [0, 0, 0], [1, 1, 0.85]),
    ...glasses,
    rod([-0.03, 0.025, 0.084], [0.03, 0.025, 0.084], 0.004, FX.ink),
    smile,
  )
}
export function shine(root: THREE.Object3D, { time }: PropClock): void {
  const rays = root.getObjectByName('rays')
  if (rays) rays.rotation.z = time * 0.5
  root.position.y += Math.sin(time * 2.2) * 0.012
}

/** Pedestal fan, turned to her. Origin on the floor. */
export const FAN_HEAD: Vec = [0, 1.13, 0]
export function buildFan(): THREE.Group {
  const cage = [0.045, -0.045].map((z) => part(new THREE.TorusGeometry(0.165, 0.007, 8, 48), toon(FX.white), [0, 0, z]))
  const wires = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2
    const [x, y] = [Math.cos(angle), Math.sin(angle)]
    return rod([x * 0.03, y * 0.03, 0.055], [x * 0.165, y * 0.165, 0.045], 0.0028, FX.white)
  })
  const blades = named('blades', group(part(cylinder(0.03, 0.03, 0.03), toon(FX.rose), [0, 0, 0], [Math.PI / 2, 0, 0])))
  for (let i = 0; i < 4; i++) {
    const blade = ball(0.062, FX.sky, [0, 0.085, 0], [0.72, 1, 0.08])
    blade.rotation.y = 0.5
    const arm = group(blade)
    arm.rotation.z = (i * Math.PI) / 2
    blades.add(arm)
  }
  const head = named(
    'head',
    group(
      ...cage,
      ...wires,
      blades,
      ball(0.05, FX.mint, [0, 0, -0.07], [1, 1, 1.2]),
      ball(0.024, FX.mint, [0, 0, 0.056], [1, 1, 0.4]),
    ),
  )
  head.position.set(...FAN_HEAD)
  return group(
    part(cylinder(0.13, 0.15, 0.03, 36), toon(FX.mint), [0, 0.015, 0]),
    rod([0, 0.03, -0.05], [0, 1.1, -0.05], 0.013, FX.white),
    head,
  )
}
export function blow(root: THREE.Object3D, { time }: PropClock): void {
  const head = root.getObjectByName('head')
  const blades = root.getObjectByName('blades')
  if (head) head.rotation.y = 0.85 + Math.sin(time * 1.6) * 0.16
  if (blades) blades.rotation.z = -time * 17
}

const TURNS_AT = 0.48
/** The canopy hangs from the tip of the shaft: mirrored there, it is inside out. */
export function buildStormUmbrella(): THREE.Group {
  const umbrella = buildUmbrella()
  umbrella.scale.setScalar(0.84)
  for (const piece of umbrella.children) {
    if (piece instanceof THREE.Mesh && piece.geometry instanceof THREE.SphereGeometry) piece.name = 'cloth'
  }
  return group(umbrella)
}
export function turnInsideOut(root: THREE.Object3D, { progress, time }: PropClock): void {
  const turned = stretch(progress, TURNS_AT - 0.012, TURNS_AT + 0.012)
  const wobble = bell((progress - TURNS_AT) / 0.1) * Math.sin(time * 40) * 0.12
  const open = 1 - 1.85 * turned + wobble + Math.sin(time * 31) * 0.035
  const wide = 1 - 0.12 * turned
  root.traverse((cloth) => {
    if (cloth.name === 'cloth') cloth.scale.set(wide, open, wide)
  })
}

/** `[progress it lands, radius, height]` from the bottom up. */
const SNOWBALLS = [
  [0.22, 0.19, 0.16],
  [0.28, 0.145, 0.44],
  [0.34, 0.112, 0.665],
] as const
const HAT_ON = 0.42
export function buildSnowman(): THREE.Group {
  const balls = SNOWBALLS.map(([, radius, y]) => named('ball', ball(radius, FX.snow, [0, y, 0], [1, 0.95, 1])))
  const eyes = [1, -1].map((side) => ball(0.013, FX.ink, [side * 0.037, 0.695, 0.102]))
  const smile = [-2, -1, 0, 1, 2].map((i) => ball(0.0065, FX.ink, [i * 0.02, 0.622 + i * i * 0.0045, 0.106]))
  const nose = part(new THREE.ConeGeometry(0.016, 0.095, 12), toon(FX.orange), [0, 0.662, 0.15], [Math.PI / 2, 0, 0])
  const buttons = [0.4, 0.46, 0.52].map((y) => ball(0.013, FX.rose, [0, y, 0.135]))
  const arms = [1, -1].map((side) =>
    tube(
      [
        [side * 0.12, 0.47, 0.02],
        [side * 0.22, 0.54, 0.03],
        [side * 0.27, 0.62, 0.02],
      ],
      0.008,
      FX.wood,
      14,
    ),
  )
  const scarf = [
    part(new THREE.TorusGeometry(0.093, 0.026, 12, 32), toon(FX.rose), [0, 0.57, 0], [Math.PI / 2, 0, 0]),
    softBox(0.05, 0.15, 0.022, 0.01, FX.rose, [0.06, 0.5, 0.115]),
    softBox(0.051, 0.022, 0.023, 0.008, FX.pink, [0.06, 0.445, 0.115]),
  ]
  const face = named('face', group(...eyes, ...smile, nose, ...buttons, ...arms, ...scarf))
  const hat = named(
    'hat',
    group(
      part(cylinder(0.135, 0.135, 0.016, 32), toon(FX.ink), [0, 0.008, 0]),
      part(cylinder(0.086, 0.08, 0.13, 32), toon(FX.ink), [0, 0.08, 0]),
      part(cylinder(0.082, 0.082, 0.03, 32), toon(FX.rose), [0, 0.032, 0]),
    ),
  )
  hat.position.set(0, 0.76, 0)
  hat.rotation.z = -0.12
  return group(...balls, face, hat)
}
export function growSnowman(root: THREE.Object3D, { progress, time }: PropClock): void {
  const balls = root.children.filter(({ name }) => name === 'ball')
  balls.forEach((snow, i) => {
    const there = Math.max(0.001, presence(progress, SNOWBALLS[i][0], 2, 1.6))
    snow.scale.set(there, there * 0.95, there)
  })
  const face = root.getObjectByName('face')
  face?.scale.setScalar(Math.max(0.001, stretch(progress, 0.38, 0.41)))
  const hat = root.getObjectByName('hat')
  if (!hat) return
  hat.visible = progress > HAT_ON - 0.05
  const patted = bell((progress - 0.5) / 0.08) + bell((progress - 0.6) / 0.08)
  hat.position.y = 0.76 + 0.5 * (1 - stretch(progress, HAT_ON - 0.05, HAT_ON)) ** 2 - 0.012 * patted
  root.rotation.z = Math.sin(time * 6) * 0.05 * stretch(progress, 0.68, 0.74)
}

/** The ground turned white: a low mound with a soft edge. */
export function buildSnowGround(): THREE.Group {
  return group(
    ball(0.78, FX.snow, [0, -0.02, -0.05], [1, 0.05, 0.62]),
    ball(0.26, FX.snow, [-0.5, -0.02, -0.2], [1, 0.32, 0.7]),
    ball(0.3, FX.snow, [-0.4, -0.03, -0.24], [1, 0.4, 0.6]),
    ball(0.24, FX.snow, [0.6, -0.03, -0.2], [1, 0.35, 0.7]),
  )
}
