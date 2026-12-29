/** Kitchen: table, tub, plate, pan and knife. Origin of each model: the hand that holds it, or the floor. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, type Keyframes, sampleKeys } from '../vrm-keyframes'
import { ball, named, rod, roundRect, slab, softBox } from './models-daily-kit'
import { cylinder, group, part, presence, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

const FLAT = [Math.PI / 2, 0, 0] as const
/** Height (m) of the work. */
const TOP = 0.94

/** A small table between her and the viewer, `top` high, with a cloth over it: her legs stay in the picture. */
function table(top: number): THREE.Group {
  const [w, d] = [0.84, 0.38]
  const legs = [1, -1].flatMap((side) =>
    [0.14, -0.14].map((z) => rod([side * 0.4, 0, z], [side * 0.36, top - 0.02, z * 0.9], 0.017, FX.wood, 0.022)),
  )
  const hem = Array.from({ length: 14 }, (_, i) =>
    ball(0.03, i % 2 ? FX.rose : FX.white, [(i - 6.5) * 0.0605, top - 0.125, d / 2 + 0.004], [1, 0.9, 0.2]),
  )
  const cloth = group(
    softBox(w + 0.02, 0.012, d + 0.02, 0.005, FX.cream, [0, top - 0.006, 0]),
    softBox(w + 0.02, 0.125, 0.012, 0.005, FX.cream, [0, top - 0.065, d / 2 + 0.006]),
    softBox(w + 0.022, 0.016, 0.0135, 0.004, FX.rose, [0, top - 0.085, d / 2 + 0.006]),
    ...hem,
  )
  const unit = group(softBox(w, 0.03, d, 0.01, FX.wood, [0, top - 0.02, 0]), ...legs, cloth)
  unit.position.z = 0.42
  return group(unit)
}

/** The table with a tub full of suds. */
export function buildSink(): THREE.Group {
  const suds = Array.from({ length: 26 }, (_, i) => {
    const angle = i * 2.4
    const out = Math.sqrt(i / 26)
    return ball(0.022 + (i % 4) * 0.006, i % 3 ? FX.white : FX.snow, [
      Math.cos(angle) * out * 0.19,
      TOP + 0.004 + (i % 3) * 0.006,
      0.42 + Math.sin(angle) * out * 0.11,
    ])
  })
  const tub = part(
    turned([
      [0, 0],
      [0.17, 0],
      [0.205, 0.13],
      [0.218, 0.134],
      [0.218, 0.146],
      [0.2, 0.146],
    ]),
    toon(FX.water),
    [0, TOP - 0.14, 0.42],
  )
  tub.scale.z = 0.66
  const soap = group(
    part(cylinder(0.026, 0.03, 0.11, 24), toon(FX.leaf), [0, 0.055, 0]),
    part(cylinder(0.009, 0.014, 0.03, 16), toon(FX.white), [0, 0.123, 0]),
    softBox(0.034, 0.034, 0.004, 0.002, FX.lemon, [0, 0.055, 0.0275]),
  )
  soap.position.set(-0.31, TOP - 0.14, 0.45)
  return group(table(TOP - 0.14), tub, soap, ...suds)
}

/** Faces the viewer; dirty until she scrubs it. */
export function buildPlate(): THREE.Group {
  const stains: readonly (readonly [number, number, number])[] = [
    [-0.03, 0.02, 0.02],
    [0.025, 0.035, 0.013],
    [0.03, -0.025, 0.022],
    [-0.025, -0.035, 0.014],
  ]
  return group(
    part(cylinder(0.098, 0.062, 0.016, 48), toon(FX.white), [0, 0, 0], FLAT),
    part(new THREE.TorusGeometry(0.094, 0.0045, 8, 56), toon(FX.water), [0, 0, 0.009]),
    part(new THREE.CircleGeometry(0.066, 44), toon(FX.snow), [0, 0, 0.0088]),
    ...stains.map(([x, y, radius]) =>
      named('stain', part(new THREE.CircleGeometry(radius, 18), toon(FX.crust), [x, y, 0.0096])),
    ),
  )
}
export function cleanPlate(root: THREE.Object3D, { progress }: PropClock): void {
  root.children
    .filter(({ name }) => name === 'stain')
    .forEach((stain, i) => {
      stain.scale.setScalar(Math.max(0.001, 1 - stretch(progress, 0.32 + i * 0.06, 0.42 + i * 0.06)))
    })
}

export function buildSponge(): THREE.Group {
  return group(
    softBox(0.105, 0.07, 0.024, 0.008, FX.lemon, [0, 0, -0.006]),
    softBox(0.105, 0.07, 0.009, 0.004, FX.leaf, [0, 0, -0.019]),
  )
}

/** The pancake leaves the pan and is back in it. */
export const FLIP = { up: 0.42, down: 0.58 } as const
/** Which way the pan points from her fist (rad round the vertical). */
const PAN_TURN = 0.5
const PAN_REACH = 0.245
/** Wrist: a dip, the flick, the catch. */
const PAN_TIP: Keyframes = [
  [0.3, 0],
  [0.37, 0.24],
  [0.43, -0.42],
  [0.5, 0],
  [FLIP.down, 0.04],
  [FLIP.down + 0.05, 0.1],
  [0.7, 0],
]
export function buildFryingPan(): THREE.Group {
  const wall = turned([
    [0, -0.016],
    [0.082, -0.016],
    [0.105, 0.018],
    [0.1, 0.018],
    [0.079, -0.009],
    [0, -0.009],
  ])
  const metal = toon(FX.ink)
  metal.side = THREE.DoubleSide
  return group(
    part(wall, metal, [0, 0, PAN_REACH]),
    part(new THREE.TorusGeometry(0.1025, 0.0032, 8, 48), toon(FX.steel), [0, 0.018, PAN_REACH], FLAT),
    rod([0, 0.004, 0.15], [0, 0, 0.05], 0.0085, FX.steelDeep),
    rod([0, 0, 0.055], [0, 0, -0.045], 0.0125, FX.wood),
  )
}
export function tossPan(root: THREE.Object3D, { progress }: PropClock): void {
  root.rotation.set(sampleKeys(PAN_TIP, progress), PAN_TURN, 0, 'YXZ')
}

export function buildPancake(): THREE.Group {
  const cake = turned([
    [0, -0.0075],
    [0.07, -0.0075],
    [0.0775, 0],
    [0.07, 0.0075],
    [0, 0.0075],
  ])
  return group(
    group(
      part(cake, toon(FX.dough)),
      part(cylinder(0.062, 0.062, 0.002, 36), toon(FX.crust), [0, 0.0075, 0]),
      part(cylinder(0.062, 0.062, 0.002, 36), toon(FX.crust), [0, -0.0075, 0]),
    ),
  )
}
/** Half a metre up, one and a half turns, and back into the pan. */
export function flipPancake(root: THREE.Object3D, { progress, time }: PropClock): void {
  const air = Math.min(1, Math.max(0, (progress - FLIP.up) / (FLIP.down - FLIP.up)))
  const tip = sampleKeys(PAN_TIP, progress) * (air > 0 && air < 1 ? 0 : 1)
  const shake = Math.sin(time * 14) * 0.012 * (1 - stretch(progress, 0.3, 0.36))
  root.rotation.set(tip, PAN_TURN, 0, 'YXZ')
  const [cake] = root.children
  cake.position.set(0, 0.004 + 2 * air * (1 - air), PAN_REACH + shake)
  cake.rotation.x = -Math.PI * 3 * air
  const landed = bell((progress - FLIP.down) / 0.05)
  cake.scale.set(1 + 0.08 * landed, 1 - 0.4 * landed, 1 + 0.08 * landed)
}

/** `CHOPS` cuts, one every `CHOP` of the emote from `CHOP_FROM` on. */
export const CHOP = 0.07
export const CHOP_FROM = 0.28
export const CHOPS = 6
/** The blade is on the board halfway through each cut. */
export const chopAt = (cut: number): number => CHOP_FROM + (cut + 0.5) * CHOP

const BOARD = TOP + 0.034
const CARROT = 0.022
const SLICE = 0.016
export function buildChoppingBoard(): THREE.Group {
  const carrot = named(
    'carrot',
    group(
      part(
        cylinder(CARROT, CARROT * 0.72, 0.13, 22).translate(0, -0.065, 0),
        toon(FX.orange),
        [0, 0, 0],
        [0, 0, Math.PI / 2],
      ),
      ...[-0.4, 0, 0.4].map((turn) =>
        part(
          new THREE.ConeGeometry(0.008, 0.06, 8),
          toon(FX.leaf),
          [0.155, 0.01, turn * 0.03],
          [turn * 0.6, 0, -Math.PI / 2 + 0.15],
        ),
      ),
    ),
  )
  carrot.position.set(0.04, BOARD + CARROT, 0.42)
  const slices = Array.from({ length: CHOPS }, (_, i) => {
    const slice = named(
      'slice',
      group(
        part(cylinder(CARROT, CARROT, 0.007, 22), toon(FX.orange)),
        part(cylinder(CARROT * 0.5, CARROT * 0.5, 0.0076, 18), toon(FX.gold)),
      ),
    )
    slice.position.set(-0.05 - (i % 3) * 0.042, BOARD + 0.005 + (i % 2) * 0.004, 0.42 + (i < 3 ? 0.03 : -0.02))
    slice.rotation.set(0.12 * (i % 3), 0, 0.16 * (i % 2))
    return slice
  })
  const greens = [-0.36, -0.31].map((x, i) => ball(0.036, i ? FX.leaf : FX.tomato, [x, TOP + 0.03, 0.4 + i * 0.05]))
  const board = slab(roundRect(0.44, 0.24, 0.03), 0.028, toon(FX.crust), 0.006)
  board.rotation.x = Math.PI / 2
  board.position.set(-0.02, BOARD - 0.014, 0.42)
  return group(table(TOP), board, carrot, ...slices, ...greens)
}
/** Each cut takes a slice off the carrot; the slice hops onto the pile. */
export function chopCarrot(root: THREE.Object3D, { progress }: PropClock): void {
  const slices = root.children.filter(({ name }) => name === 'slice')
  slices.forEach((slice, i) => {
    const out = presence(progress, chopAt(i), 2, 3)
    slice.scale.setScalar(Math.max(0.001, out))
    slice.position.y = BOARD + 0.005 + (i % 2) * 0.004 + bell((progress - chopAt(i)) / 0.05) * 0.07
  })
  const carrot = root.getObjectByName('carrot')
  const cut = slices.reduce((sum, _, i) => sum + stretch(progress, chopAt(i), chopAt(i) + 0.02), 0)
  const body = carrot?.children[0]
  if (!carrot || !body) return
  body.scale.y = 1 - (cut * SLICE) / 0.13
  carrot.position.x = 0.04 - cut * SLICE
  body.position.x = cut * SLICE
}

/** Blade along the thumb, edge down when the palm looks sideways. */
export function buildKnife(): THREE.Group {
  const blade = slab(
    [
      [0.008, 0.05],
      [0.008, 0.2],
      [-0.012, 0.222],
      [-0.034, 0.18],
      [-0.036, 0.05],
    ],
    0.004,
    toon(FX.steel),
    0.0012,
  )
  const rivets = [-0.03, 0.012].map((y) => ball(0.0035, FX.gold, [0, y, 0.0085]))
  return group(blade, softBox(0.022, 0.108, 0.016, 0.006, FX.wood, [0, -0.006, 0]), ...rivets)
}
