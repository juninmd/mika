/** Skipping, lifting, drinking, sneezing and a sore tummy. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, easePose } from '../vrm-keyframes'
import { ball, named, rod, slab, softBox } from './models-daily-kit'
import { cylinder, group, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

const TURN = Math.PI * 2
const SECONDS = 6.8
/** The rope swings between these two moments; it rests on the floor, behind her heels, then before her toes. */
const [SWINGS, STOPS] = [0.29, 0.83]
const REST = 0.4
const JUMPS = 5
/** Share of the swing spent getting up to speed, and slowing down. */
const RAMP = 0.1
/** Radians around the bottom of the swing during which she is off the floor. */
const AIRBORNE = 1.6
/** Seconds the body takes to follow (`LEAP_OMEGA` in the driver): she leaves that much earlier. */
const LEAD = 0.05

const swing = (progress: number): number => {
  const s = stretch(progress, SWINGS, STOPS)
  const end = 1 - s
  const steady = 1 / (1 - RAMP)
  if (s < RAMP) return (steady * s * s) / (2 * RAMP)
  if (end < RAMP) return 1 - (steady * end * end) / (2 * RAMP)
  return steady * (s - RAMP / 2)
}
const travelled = (progress: number): number => swing(progress) * (TURN * JUMPS + TURN - REST * 2)

/** Rope and jump on one clock. `turn` is the rope's angle: 0 under her feet, half a turn overhead. */
export const JUMP = {
  seconds: SECONDS,
  lift: 0.14,
  turn: (progress: number): number => TURN - REST - travelled(progress),
  going: (progress: number): number =>
    stretch(progress, SWINGS, SWINGS + 0.05) * (1 - stretch(progress, STOPS - 0.05, STOPS)),
  height: (progress: number): number => {
    const sinceFirst = travelled(progress + LEAD / SECONDS) - (TURN - REST)
    const nearest = Math.min(JUMPS - 1, Math.max(0, Math.round(sinceFirst / TURN)))
    const away = (sinceFirst - nearest * TURN) / AIRBORNE
    return JUMP.lift * Math.max(0, 1 - away * away)
  },
} as const

const ROPE_REACH = 1.23
/** From fist to fist, one metre apart, hanging along +X: `turnRope` stretches it to the real distance. */
export function buildRope(): THREE.Group {
  const points = Array.from({ length: 41 }, (_, i) => {
    const y = i / 40
    // Flatter than a hanging rope: it has to clear both shoes, not only the middle.
    return new THREE.Vector3((1 - Math.abs(y * 2 - 1) ** 4) ** 0.5 * ROPE_REACH, y, 0)
  })
  const rope = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 90, 0.0075, 8), toon(FX.lemon))
  return group(rope)
}
export function turnRope(root: THREE.Object3D, { progress, span }: PropClock): void {
  const [rope] = root.children
  const angle = JUMP.turn(progress)
  rope.rotation.y = -angle
  // Long enough to clear the toes in front; straight below her the floor stops it.
  const down = Math.cos(angle) * ROPE_REACH
  rope.scale.x = Math.min(1, (root.position.y - 0.012) / Math.max(0.01, down))
  rope.scale.y = span ?? 1
}
export function buildRopeHandle(): THREE.Group {
  return group(
    rod([0, -0.06, 0], [0, 0.065, 0], 0.0135, FX.rose),
    rod([0, 0.062, 0], [0, 0.078, 0], 0.0155, FX.white),
    ball(0.0165, FX.white, [0, -0.062, 0], [1, 0.6, 1]),
  )
}

export function buildDumbbell(): THREE.Group {
  const plates = [1, -1].flatMap((side) => [
    part(cylinder(0.056, 0.056, 0.032, 6), toon(FX.rose), [0, side * 0.076, 0]),
    part(cylinder(0.044, 0.044, 0.024, 6), toon(FX.pink), [0, side * 0.104, 0]),
  ])
  return group(rod([0, -0.09, 0], [0, 0.09, 0], 0.012, FX.steel), ...plates)
}

const BOTTLE = { bottom: -0.085, water: 0.15 } as const
/** Metres from the fist to the lip of the bottle. */
export const BOTTLE_MOUTH = 0.135
export function buildBottle(): THREE.Group {
  const shell = part(
    turned(
      [
        [0, 0],
        [0.034, 0],
        [0.036, 0.008],
        [0.036, 0.15],
        [0.03, 0.172],
        [0.0145, 0.19],
        [0.0145, 0.218],
      ],
      32,
    ),
    toon(FX.waterLight, 0.42),
    [0, BOTTLE.bottom, 0],
  )
  const water = named(
    'water',
    part(cylinder(0.0325, 0.0325, 1, 28).translate(0, 0.5, 0), toon(FX.water, 0.88), [0, BOTTLE.bottom + 0.004, 0]),
  )
  water.renderOrder = -1
  const band = part(new THREE.CylinderGeometry(0.0368, 0.0368, 0.034, 30, 1, true), toon(FX.pink), [
    0,
    BOTTLE.bottom + 0.112,
    0,
  ])
  return group(water, shell, band, rod([0, 0.112, 0], [0, 0.118, 0], 0.0175, FX.rose))
}
export const SIPS = { from: 0.4, to: 0.57 } as const
export function drainBottle(root: THREE.Object3D, { progress }: PropClock): void {
  const water = root.getObjectByName('water')
  if (water) water.scale.y = BOTTLE.water * (1 - 0.72 * stretch(progress, SIPS.from, SIPS.to))
}

/** The loose end hangs from the front of the roll and flutters. */
export function buildToiletRoll(): THREE.Group {
  const sheets = named('sheets', group())
  for (let i = 0; i < 5; i++) {
    const tint = i % 2 ? FX.cream : FX.white
    const sheet = part(new THREE.BoxGeometry(0.092, 0.05, 0.0022).translate(0, -0.025, 0), toon(tint))
    sheets.add(sheet)
  }
  sheets.position.set(0, 0.04, 0.058)
  const lying: [number, number, number] = [0, 0, Math.PI / 2]
  return group(
    part(cylinder(0.058, 0.058, 0.095, 34), toon(FX.white), [0, 0.04, 0], lying),
    part(cylinder(0.022, 0.022, 0.0965, 24), toon(FX.creamShade), [0, 0.04, 0], lying),
    part(cylinder(0.016, 0.016, 0.098, 20), toon(FX.wood), [0, 0.04, 0], lying),
    sheets,
  )
}
export function flutterRoll(root: THREE.Object3D, { time }: PropClock): void {
  const sheets = root.getObjectByName('sheets')
  let [y, z] = [0, 0]
  sheets?.children.forEach((sheet, i) => {
    const lean = Math.sin(time * 9 - i * 0.9) * 0.09 * i
    sheet.position.set(0, y, z)
    sheet.rotation.x = lean
    y -= Math.cos(lean) * 0.05
    z -= Math.sin(lean) * 0.05
  })
}

/** When her tummy twists; the zigzags jump out at both sides of it. */
export const CRAMPS = [0.35, 0.57] as const
export function buildGrumble(): THREE.Group {
  const zigzag = (): THREE.Mesh =>
    slab(
      [
        [0, 0.011],
        [0.03, 0.034],
        [0.045, 0.004],
        [0.075, 0.026],
        [0.105, -0.004],
        [0.074, 0.006],
        [0.047, -0.024],
        [0.031, 0.008],
      ],
      0.012,
      toon(FX.violet),
      0.003,
    )
  const marks = [-0.45, 0.05, 0.5].flatMap((tilt) =>
    [1, -1].map((side) => {
      const mark = zigzag()
      const angle = side > 0 ? tilt : Math.PI - tilt
      mark.position.set(Math.cos(angle) * 0.19, Math.sin(angle) * 0.17, 0)
      mark.rotation.z = angle
      return mark
    }),
  )
  return group(...marks)
}
export function grumble(root: THREE.Object3D, { progress, time }: PropClock): void {
  const pain = CRAMPS.reduce((sum, at) => sum + bell((progress - at + 0.07) / 0.14), 0)
  root.children.forEach((mark, i) => {
    mark.scale.setScalar(Math.max(0.001, pain * (1 + Math.sin(time * 26 + i * 2) * 0.16)))
  })
}

/** A sheet pinched in the middle; its corners open like petals. */
export function buildTissue(): THREE.Group {
  const petals = Array.from({ length: 7 }, (_, i) => {
    const petal = ball(
      0.042,
      i % 2 ? FX.white : FX.snow,
      [Math.cos(i * 0.9) * 0.026, 0.012 + (i % 3) * 0.012, Math.sin(i * 0.9) * 0.02],
      [1, 0.8, 0.3],
    )
    petal.rotation.set(0.2, i * 0.9, 0.35)
    return petal
  })
  return group(...petals)
}
export function buildTissueBox(): THREE.Group {
  const sheet = slab(
    [
      [-0.03, 0],
      [0.03, 0],
      [0.043, 0.055],
      [0.012, 0.04],
      [-0.008, 0.066],
      [-0.036, 0.044],
    ],
    0.008,
    toon(FX.white),
    0.002,
  )
  sheet.position.set(0, 0.085, 0)
  return group(
    softBox(0.155, 0.075, 0.095, 0.01, FX.sky, [0, 0.048, 0]),
    softBox(0.157, 0.018, 0.097, 0.006, FX.white, [0, 0.03, 0]),
    softBox(0.075, 0.004, 0.04, 0.002, FX.waterDeep, [0, 0.086, 0]),
    sheet,
  )
}
/** The sneeze itself. */
export const ACHOO = 0.49
/** The box jumps with it. */
export function startleBox(root: THREE.Object3D, { progress }: PropClock): void {
  root.position.y += bell((progress - ACHOO) / 0.08) * 0.05
  root.rotateZ(easePose(bell((progress - ACHOO) / 0.1)) * 0.25)
}
