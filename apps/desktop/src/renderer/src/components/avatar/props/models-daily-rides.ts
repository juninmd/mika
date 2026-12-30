/** Taxi and car. Everything stands on the floor, seen from where she stands, except what she holds. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, easePose, type Keyframes, sampleKeys } from '../vrm-keyframes'
import { ball, named, rod, slab, softBox } from './models-daily-kit'
import { cylinder, group, paint, part, toon } from './prop-kit'
import type { PropClock } from './prop-types'

const SIDEWAYS = [Math.PI / 2, 0, 0] as const

/** `[text]` on a plate, a sign or a number. */
function lettering(text: string, ink: string, ground: string): THREE.MeshBasicMaterial {
  const map = paint(256, (g, s) => {
    g.fillStyle = ground
    g.fillRect(0, 0, s, s)
    g.fillStyle = ink
    g.font = `900 ${s * 0.36}px sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    // The panel is three times wider than tall.
    g.setTransform(1, 0, 0, 2.2, 0, 0)
    g.fillText(text, s / 2, s / 4.4, s * 0.86)
  })
  return new THREE.MeshBasicMaterial({ map, toneMapped: false })
}

const wheel = (radius: number, width: number): THREE.Group =>
  group(
    part(cylinder(radius, radius, width, 34), toon(FX.ink), [0, 0, 0], SIDEWAYS),
    part(cylinder(radius * 0.6, radius * 0.6, width * 1.06, 26), toon(FX.steel), [0, 0, 0], SIDEWAYS),
    ...[0, 1, 2].map((i) =>
      part(
        softBox(radius * 1.05, radius * 0.16, width * 1.1, 0.004, FX.steelDeep).geometry,
        toon(FX.steelDeep),
        [0, 0, 0],
        [0, 0, (i * Math.PI) / 3],
      ),
    ),
  )

const TAXI: [number, number][] = [
  [-0.52, 0.1],
  [0.52, 0.1],
  [0.55, 0.2],
  [0.53, 0.31],
  [0.3, 0.36],
  [0.17, 0.57],
  [-0.25, 0.57],
  [-0.39, 0.36],
  [-0.54, 0.33],
  [-0.55, 0.2],
]
/** Seen from its side, the nose to the right. */
export function buildTaxi(): THREE.Group {
  const depth = 0.46
  const face = depth / 2
  const pane = (points: [number, number][]) => slab(points, 0.012, toon(FX.waterLight), 0.003).translateZ(face)
  const checkers = Array.from({ length: 22 }, (_, i) =>
    part(new THREE.PlaneGeometry(0.022, 0.022), toon(i % 2 ? FX.white : FX.ink), [
      -0.231 + Math.floor(i / 2) * 0.044 + (i % 2) * 0.022,
      0.285,
      face + 0.004,
    ]),
  ).concat(
    Array.from({ length: 22 }, (_, i) =>
      part(new THREE.PlaneGeometry(0.022, 0.022), toon(i % 2 ? FX.ink : FX.white), [
        -0.231 + Math.floor(i / 2) * 0.044 + (i % 2) * 0.022,
        0.263,
        face + 0.004,
      ]),
    ),
  )
  const wheels = [-0.32, 0.33].flatMap((x) =>
    [face - 0.02, -face + 0.02].map((z) => {
      const round = named('wheel', wheel(0.105, 0.07))
      round.position.set(x, 0.105, z)
      return round
    }),
  )
  const sign = group(
    softBox(0.17, 0.066, 0.06, 0.014, FX.ink),
    part(new THREE.PlaneGeometry(0.15, 0.05), lettering('TAXI', FX.ink, FX.flameCore), [0, 0, 0.031]),
  )
  sign.position.set(-0.04, 0.612, 0)
  const car = group(
    slab(TAXI, depth, toon(FX.gold), 0.03),
    pane([
      [-0.03, 0.38],
      [0.24, 0.38],
      [0.145, 0.535],
      [-0.03, 0.535],
    ]),
    pane([
      [-0.34, 0.38],
      [-0.06, 0.38],
      [-0.06, 0.535],
      [-0.235, 0.535],
    ]),
    softBox(0.05, 0.011, 0.012, 0.004, FX.steel, [0, 0.335, face]),
    ...checkers,
    sign,
    ball(0.04, FX.flameCore, [0.54, 0.25, face - 0.07], [0.6, 1, 1]),
    ball(0.03, FX.rose, [-0.545, 0.27, face - 0.06], [0.5, 1, 1]),
    softBox(0.06, 0.04, 0.44, 0.014, FX.steel, [0.55, 0.13, 0]),
    softBox(0.06, 0.04, 0.44, 0.014, FX.steel, [-0.55, 0.13, 0]),
    ...wheels,
  )
  return group(car)
}
/** The taxi rolls in, and stops here. */
export const TAXI_STOPS = 0.6
export function rollTaxi(root: THREE.Object3D, { progress, time }: PropClock): void {
  const far = 1 - easePose((progress - 0.4) / (TAXI_STOPS - 0.4))
  root.scale.setScalar(1)
  const [car] = root.children
  car.position.x = -1.9 * far + easePose((progress - 0.84) / 0.14) * 2.2
  // The brake pushes the nose down; standing still, the engine shakes it.
  car.rotation.z = -0.07 * bell((progress - TAXI_STOPS + 0.05) / 0.1)
  car.position.y = Math.abs(Math.sin(time * 24)) * 0.004
  for (const part of car.children) if (part.name === 'wheel') part.rotation.z = -car.position.x / 0.105
}

/** Steering, in radians seen from the front, on the clock of the emote's poses. */
const STEER: Keyframes = [
  [0.24, 0],
  [0.36, -0.52],
  [0.43, -0.52],
  [0.56, 0.52],
  [0.62, 0.52],
  [0.72, 0],
]
export function buildSteeringWheel(): THREE.Group {
  const rim = part(new THREE.TorusGeometry(0.142, 0.0125, 12, 48), toon(FX.ink))
  const turning = named(
    'rim',
    group(
      rim,
      rod([-0.14, 0, 0], [0.14, 0, 0], 0.011, FX.steelDeep),
      rod([0, 0, 0], [0, -0.14, 0], 0.011, FX.steelDeep),
      ball(0.038, FX.rose, [0, 0, 0.004], [1, 1, 0.45]),
    ),
  )
  return group(turning)
}
export function steer(root: THREE.Object3D, { progress }: PropClock): void {
  const rim = root.getObjectByName('rim')
  if (rim) rim.rotation.z = sampleKeys(STEER, progress)
}

const road = (): THREE.Object3D[] => {
  const dash = Array.from({ length: 5 }, () =>
    named('dash', part(new THREE.PlaneGeometry(0.05, 0.22), toon(FX.white), [0, 0.004, 0], [-Math.PI / 2, 0, 0])),
  )
  return [part(new THREE.PlaneGeometry(1.3, 2.4), toon(FX.storm), [0, 0.001, 0.1], [-Math.PI / 2, 0, 0]), ...dash]
}
/** A small convertible around her, its nose to the viewer. */
export function buildConvertible(): THREE.Group {
  const half = 0.36
  const paintwork = FX.rose
  // Side outline (z, y): boot, open cabin, bonnet; pulled across her width.
  const body = slab(
    [
      [-0.52, 0.16],
      [0.8, 0.16],
      [0.86, 0.34],
      [0.78, 0.5],
      [0.42, 0.68],
      [0.34, 0.8],
      [0.22, 0.8],
      [0.2, 0.6],
      [-0.26, 0.6],
      [-0.3, 0.82],
      [-0.5, 0.8],
      [-0.56, 0.5],
    ],
    half * 2,
    toon(paintwork),
    0.045,
  )
  body.rotation.y = -Math.PI / 2
  const doors = [half - 0.02, -half + 0.02].map((x) => softBox(0.05, 0.3, 0.62, 0.02, paintwork, [x, 0.69, -0.02]))
  const lights = [-0.23, 0.23].flatMap((x) => [
    ball(0.088, FX.white, [x, 0.47, 0.9], [1, 1, 0.5]),
    ball(0.066, FX.ink, [x + Math.sign(x) * -0.012, 0.47, 0.922], [1, 1, 0.5]),
    ball(0.022, FX.white, [x, 0.495, 0.955], [1, 1, 0.5]),
  ])
  const wheels = [-0.35, 0.35].map((x) => {
    const tyre = named(
      'tyre',
      group(part(cylinder(0.17, 0.17, 0.12, 34), toon(FX.ink), [0, 0, 0], [0, 0, Math.PI / 2])),
    )
    tyre.position.set(x, 0.17, 0.62)
    return tyre
  })
  const mirrors = [-0.42, 0.42].map((x) => softBox(0.09, 0.06, 0.04, 0.016, paintwork, [x, 0.86, 0.3]))
  const plate = part(new THREE.PlaneGeometry(0.21, 0.07), lettering('MIKA', FX.ink, FX.white), [0, 0.215, 0.93])
  // Its smile.
  const grille = part(
    new THREE.TorusGeometry(0.11, 0.013, 10, 34, Math.PI),
    toon(FX.ink),
    [0, 0.43, 0.945],
    [0, 0, Math.PI],
  )
  const seat = softBox(0.4, 0.5, 0.09, 0.04, FX.cream, [0, 0.95, -0.24])
  return group(
    ...road(),
    named(
      'car',
      group(
        body,
        ...doors,
        ...lights,
        ...wheels,
        ...mirrors,
        grille,
        softBox(0.7, 0.07, 0.07, 0.03, FX.steel, [0, 0.215, 0.89]),
        plate,
        seat,
        rod([-0.34, 0.8, 0.32], [-0.29, 0.97, 0.28], 0.01, FX.steel),
        rod([0.34, 0.8, 0.32], [0.29, 0.97, 0.28], 0.01, FX.steel),
        softBox(0.12, 0.006, 0.38, 0.002, FX.white, [0, 0.655, 0.6]).rotateX(0.46),
      ),
    ),
  )
}
export function driveCar(root: THREE.Object3D, { progress, time }: PropClock): void {
  const turn = sampleKeys(STEER, progress)
  const car = root.getObjectByName('car')
  if (car) {
    car.rotation.z = turn * 0.05
    car.position.y = Math.abs(Math.sin(time * 9)) * 0.007
    for (const tyre of car.children) if (tyre.name === 'tyre') tyre.rotation.set(time * 14, turn * 0.7, 0, 'YXZ')
  }
  root.children
    .filter(({ name }) => name === 'dash')
    .forEach((dash, i) => {
      dash.position.z = 1.25 - ((time * 1.7 + i * 0.46) % 2.3)
    })
}
