/** The kitchen at any hour: the fridge and its treasures, the jug and the glass. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { ball, named, rod, softBox, tube } from './models-daily-kit'
import { cylinder, glow, group, heartShape, part, stretch, toon, turned } from './prop-kit'
import type { PropClock, Vec } from './prop-types'

const SIZE = { x: 0.44, y: 1.6, z: 0.42 } as const
const LIGHT_ON = 0.31
export const FRIDGE_AT: Vec = [-0.46, 0, -0.24]

const bottle = (color: string, cap: string, at: Vec): THREE.Group => {
  const [x, y, z] = at
  return group(
    part(
      turned([
        [0, 0],
        [0.026, 0],
        [0.026, 0.09],
        [0.011, 0.125],
        [0.011, 0.15],
      ]),
      toon(color),
      [x, y, z],
    ),
    part(cylinder(0.013, 0.013, 0.014, 14), toon(cap), [x, y + 0.155, z]),
  )
}
const SHELVES = [0.3, 0.64, 0.98] as const
function buildFood(): THREE.Object3D[] {
  const [low, mid, high] = SHELVES
  const eggs = [-0.11, -0.055, 0].map((x) => ball(0.022, FX.creamShade, [x - 0.05, mid + 0.04, 0.08], [1, 1.25, 1]))
  const cake = group(
    part(cylinder(0.085, 0.085, 0.06, 32), toon(FX.pink), [0.02, high + 0.055, 0.04]),
    part(cylinder(0.087, 0.087, 0.016, 32), toon(FX.cream), [0.02, high + 0.09, 0.04]),
    ball(0.016, FX.cherry, [0.02, high + 0.11, 0.04]),
  )
  return [
    cake,
    bottle(FX.leaf, FX.gold, [-0.16, high + 0.012, 0.03]),
    ...eggs,
    softBox(0.2, 0.024, 0.07, 0.008, FX.violet, [-0.1, mid + 0.022, 0.08]),
    softBox(0.075, 0.15, 0.075, 0.006, FX.white, [0.13, mid + 0.09, 0.05]),
    softBox(0.077, 0.05, 0.077, 0.006, FX.water, [0.13, mid + 0.08, 0.05]),
    ball(0.085, FX.leaf, [-0.11, low + 0.09, 0.04], [1, 0.9, 0.9]),
    ball(0.045, FX.tomato, [0.04, low + 0.055, 0.09]),
    ball(0.045, FX.orange, [0.14, low + 0.055, 0.07]),
    softBox(0.34, 0.17, 0.3, 0.02, FX.sky, [0, 0.16, 0]),
    ...[-0.13, -0.02, 0.09].map((x) =>
      part(new THREE.ConeGeometry(0.02, 0.13, 12), toon(FX.orange), [x, 0.2, 0.17], [0, 0, 1.4]),
    ),
    bottle(FX.rose, FX.white, [0.17, high + 0.012, -0.02]),
  ]
}

function buildDoor(): THREE.Group {
  const { x, y, z } = SIZE
  const magnets = [
    part(new THREE.ShapeGeometry(heartShape(0.026)), toon(FX.rose), [0.17, 1.3, 0.052]),
    softBox(0.1, 0.12, 0.004, 0.0015, FX.cream, [0.22, 1.0, 0.05]),
    ball(0.011, FX.lemon, [0.22, 1.05, 0.055]),
    ball(0.011, FX.violet, [0.1, 1.12, 0.052]),
  ]
  const door = named(
    'door',
    group(
      softBox(x, y, 0.05, 0.022, FX.mint, [x / 2, y / 2 + 0.06, 0.022]),
      softBox(x - 0.06, y - 0.08, 0.012, 0.005, FX.white, [x / 2, y / 2 + 0.06, -0.006]),
      ...[0.36, 0.76].flatMap((shelf) => [
        softBox(x - 0.1, 0.05, 0.06, 0.01, FX.waterLight, [x / 2, shelf, -0.04]),
        bottle(FX.gold, FX.rose, [0.1, shelf - 0.01, -0.04]),
        bottle(FX.tomato, FX.white, [0.2, shelf - 0.01, -0.04]),
        bottle(FX.leafDeep, FX.lemon, [0.3, shelf - 0.01, -0.04]),
      ]),
      tube(
        [
          [x - 0.022, 1.26, 0.045],
          [x - 0.022, 1.24, 0.085],
          [x - 0.022, 1.02, 0.085],
          [x - 0.022, 1.0, 0.045],
        ],
        0.011,
        FX.steel,
        24,
      ),
      ...magnets,
    ),
  )
  door.position.set(-x / 2, 0, z / 2)
  return door
}

/** Origin on the floor, in the middle; it opens toward the viewer, away from her. */
export function buildFridge(): THREE.Group {
  const { x, y, z } = SIZE
  const middle = y / 2 + 0.06
  const walls = [
    ...[1, -1].map((side) => softBox(0.035, y, z, 0.014, FX.mint, [side * (x / 2 - 0.017), middle, 0])),
    ...[0.077, y + 0.043].map((at) => softBox(x, 0.035, z, 0.014, FX.mint, [0, at, 0])),
    softBox(x, y, 0.03, 0.012, FX.mint, [0, middle, -z / 2 + 0.015]),
    softBox(x - 0.07, y - 0.07, 0.01, 0.003, FX.white, [0, middle, -z / 2 + 0.035]),
  ]
  const shelves = SHELVES.map((at) => softBox(x - 0.07, 0.01, z - 0.07, 0.003, FX.waterLight, [0, at, -0.01]))
  const lamp = named(
    'lamp',
    group(
      part(new THREE.PlaneGeometry(x - 0.07, y - 0.07), glow(FX.flameCore, 0.28), [0, middle, z / 2 - 0.03]),
      part(new THREE.CircleGeometry(0.62, 40), glow(FX.flameCore, 0.1), [0, middle, -z / 2 - 0.02]),
      ball(0.022, FX.flameCore, [0, y - 0.01, 0]),
    ),
  )
  const feet = [1, -1].map((side) => rod([side * 0.19, 0.07, 0.12], [side * 0.19, 0, 0.12], 0.018, FX.steelDeep))
  return group(...walls, ...shelves, ...buildFood(), lamp, ...feet, buildDoor())
}
export function openFridge(root: THREE.Object3D, { progress, time }: PropClock): void {
  const open = stretch(progress, 0.28, 0.42) * (1 - stretch(progress, 0.7, 0.79))
  const door = root.getObjectByName('door')
  if (door) door.rotation.y = -1.95 * open
  const lamp = root.getObjectByName('lamp')
  if (lamp) {
    lamp.visible = progress > LIGHT_ON && open > 0.02
    lamp.scale.z = 1 + Math.sin(time * 9) * 0.01
  }
}

/** Caramel pudding on its plate, on her open palm. */
export function buildPudding(): THREE.Group {
  const flan = named(
    'flan',
    group(
      part(
        turned(
          [
            [0, 0],
            [0.052, 0],
            [0.04, 0.05],
            [0, 0.05],
          ],
          32,
        ),
        toon(FX.seed),
        [0, 0.008, 0],
      ),
      part(
        turned(
          [
            [0.0405, 0.044],
            [0.041, 0.05],
            [0.036, 0.057],
            [0, 0.058],
          ],
          32,
        ),
        toon(FX.coffee),
        [0, 0.008, 0],
      ),
      part(
        turned(
          [
            [0.026, 0.05],
            [0.02, 0.07],
            [0, 0.082],
          ],
          20,
        ),
        toon(FX.white),
        [0, 0.012, 0],
      ),
      ball(0.012, FX.cherry, [0, 0.1, 0]),
    ),
  )
  return group(
    part(
      turned(
        [
          [0, 0],
          [0.05, 0],
          [0.074, 0.01],
          [0.072, 0.013],
          [0, 0.006],
        ],
        32,
      ),
      toon(FX.white),
    ),
    flan,
  )
}
export function jiggle(root: THREE.Object3D, { time }: PropClock): void {
  const flan = root.getObjectByName('flan')
  if (!flan) return
  const wobble = Math.sin(time * 17) * 0.05
  flan.scale.set(1 + wobble, 1 - wobble, 1 + wobble)
  flan.rotation.z = Math.sin(time * 13) * 0.05
}

export const POUR = { from: 0.29, to: 0.42 } as const
export const GLASS_SIPS = { from: 0.565, to: 0.685 } as const
export const GLASS_RIM = 0.062
const DEPTH = 0.1
/** Tumbler through her fist; the stream lands in it, so it belongs to it. */
export function buildGlass(): THREE.Group {
  const wall = toon(FX.waterLight, 0.38)
  wall.side = THREE.DoubleSide
  wall.depthWrite = false
  const water = named(
    'water',
    part(cylinder(0.031, 0.026, DEPTH, 28).translate(0, DEPTH / 2, 0), toon(FX.water, 0.8), [0, -0.055, 0]),
  )
  const rim = part(
    new THREE.TorusGeometry(0.0355, 0.002, 8, 32),
    toon(FX.white),
    [0, GLASS_RIM, 0],
    [Math.PI / 2, 0, 0],
  )
  const stream = named('stream', part(cylinder(0.006, 0.0045, 0.2, 14), toon(FX.sky, 0.9), [0, 0.06, 0]))
  return group(
    water,
    part(
      turned(
        [
          [0, -0.062],
          [0.028, -0.062],
          [0.0355, GLASS_RIM],
        ],
        32,
      ),
      wall,
    ),
    rim,
    stream,
  )
}
export function fillGlass(root: THREE.Object3D, { progress, time }: PropClock): void {
  const level =
    stretch(progress, POUR.from + 0.01, POUR.to) * (1 - 0.92 * stretch(progress, GLASS_SIPS.from, GLASS_SIPS.to))
  root.getObjectByName('water')?.scale.set(1, Math.max(0.001, level * 0.9), 1)
  const stream = root.getObjectByName('stream')
  if (!stream) return
  stream.visible = progress < POUR.to - 0.01 && progress > POUR.from
  stream.scale.x = 1 + Math.sin(time * 50) * 0.12
}

/** The handle goes through her fist; the jug hangs on the palm side (+Z) with the spout beyond it. */
export function buildJug(): THREE.Group {
  const glass = toon(FX.waterLight, 0.45)
  glass.side = THREE.DoubleSide
  glass.depthWrite = false
  const jug = group(
    part(
      turned(
        [
          [0, -0.09],
          [0.05, -0.09],
          [0.062, -0.03],
          [0.05, 0.05],
          [0.056, 0.09],
        ],
        36,
      ),
      glass,
    ),
    named('water', part(cylinder(0.052, 0.05, 0.1, 32).translate(0, 0.05, 0), toon(FX.water, 0.75), [0, -0.086, 0])),
    part(new THREE.TorusGeometry(0.056, 0.003, 8, 36), toon(FX.white), [0, 0.09, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.ConeGeometry(0.02, 0.035, 14), toon(FX.waterLight, 0.6), [0, 0.082, 0.056], [2.5, 0, 0]),
    ...[-0.02, 0.022].map((x, i) =>
      part(cylinder(0.024, 0.024, 0.006, 22), toon(FX.lemon), [x, -0.03 + i * 0.03, 0.022], [1.3, 0, 0.3]),
    ),
  )
  jug.position.set(0, 0, 0.088)
  return group(
    jug,
    tube(
      [
        [0, 0.066, 0.035],
        [0, 0.056, 0.004],
        [0, -0.05, 0],
        [0, -0.066, 0.034],
      ],
      0.0085,
      FX.water,
      24,
    ),
  )
}
export function emptyJug(root: THREE.Object3D, { progress }: PropClock): void {
  root.getObjectByName('water')?.scale.set(1, 1 - 0.55 * stretch(progress, POUR.from, POUR.to), 1)
}
