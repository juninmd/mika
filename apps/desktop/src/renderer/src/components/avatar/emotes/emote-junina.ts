/** Festa junina: the dress, the square dance and the round by the fire. Arm angles are solved by IK. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, easePose, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import type { Walk } from '../vrm-walk'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const skirtHold = arms(
  [-0.26, -0.08, 0.88, -0.1, 0.03, 0.42, 0.05, -0.1, 0.31],
  [0.29, -0.28, -0.63, -0.42, -0.63, -0.52, -0.03, 0.6, -0.46],
  { rightGrip: 0.6, leftGrip: 0.6, chestX: -0.03 },
)
const skirtRight = arms(
  [-0.02, -0.2, 0.82, -0.3, 0.9, 0.12, 0.2, -0.6, 0.45],
  [0.03, -0.04, -0.93, -0.28, -0.59, -0.51, -0.23, 0.35, -0.11],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: 0.02, headZ: 0.14, chestX: -0.03 },
)
const skirtLeft = arms(
  [-0.06, -0.02, 0.86, -0.34, 0.42, 0.71, -0.07, -0.32, 0.08],
  [0.01, 0.08, -0.72, -0.2, -0.79, -0.11, 0.09, 0.6, -0.43],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: -0.1, headZ: -0.12, chestX: -0.03 },
)
const twirlUp = arms(
  [-0.4, 0.33, -0.25, -0.41, 1.64, -0.46, -0.26, 0.24, -0.26],
  [0.11, -0.07, -0.77, -0.13, -0.61, -0.5, -0.15, 0.5, -0.13],
  { rightGrip: 0.15, leftGrip: 0.6, headX: -0.03, chestX: -0.04, spineZ: -0.03 },
)
const clapHigh = arms(
  [0.31, 1.14, 0.61, -0.52, 1.93, -0.38, 0.09, 0.26, -0.37],
  [-0.6, 0.18, -1.37, 0.73, -1.88, 0.3, 0.01, -0.4, 0.11],
  { rightGrip: 0.05, leftGrip: 0.05, spineZ: -0.05 },
)
const curtsy = arms(
  [-0.39, -0.48, 0.79, 0.37, 0.39, -0.05, -0.03, -0.16, 0.23],
  [0.24, -0.03, -0.93, 0.2, -0.43, 0.64, -0.69, 0.09, -0.69],
  { rightGrip: 0.6, leftGrip: 0.6, headX: 0.16, headZ: -0.06, chestX: 0.14 },
)
const armsRight = arms(
  [-1.08, 0.21, 0.3, -1.05, 1.71, 0.6, 0.19, -0.6, 0.24],
  [0.1, 0.29, -1.32, -0.34, -1.47, -0.08, -0.38, -0.55, 0.44],
  { rightGrip: 0.1, leftGrip: 0.1, headZ: 0.08, chestX: -0.04, spineZ: 0.03 },
)
const armsLeft = arms(
  [0.02, -0.69, 1.21, -0.22, 1.61, 0.45, -0.39, 0.24, -0.58],
  [-1.03, -0.12, -0.25, -0.03, -1.58, 0.31, -0.11, 0.02, 0.25],
  { rightGrip: 0.1, leftGrip: 0.1, headZ: -0.08, chestX: -0.04, spineZ: -0.12 },
)

const TAU = Math.PI * 2
const still = { x: 0, z: 0, turn: 0, spin: 0 }

/** Progress at which the dress bursts out of the pirouette. */
export const DRESS_ON = 0.32
const DRESS_SPIN: Keyframes = [
  [0.18, 0],
  [0.46, TAU],
]
const showDress: Walk = (progress) => ({ ...still, spin: sampleKeys(DRESS_SPIN, progress) % TAU })

/** Swishes the skirt from side to side once it is on. */
function swish(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin((progress - 0.56) * Math.PI * 14) * amount * bell((progress - 0.54) / 0.28)
  pose.spineZ += sway * 0.05
  pose.spineY += sway * 0.12
  pose.headZ -= sway * 0.05
  kneeBob(pose, hop((progress - 0.16) * Math.PI * 10) * 0.6 * amount * swell(progress, 0.16, 0.06))
}

/** Beats of the baião in the whole dance. */
const BEATS = 14
const QUADRILHA_SPIN: Keyframes = [
  [0.58, 0],
  [0.79, TAU],
]
const SIDE: Keyframes = [
  [0.1, 0],
  [0.18, -0.1],
  [0.24, -0.1],
  [0.33, 0.1],
  [0.38, 0.1],
  [0.47, 0],
]
const sideToSide: Walk = (progress) => ({
  ...still,
  x: sampleKeys(SIDE, progress),
  spin: sampleKeys(QUADRILHA_SPIN, progress) % TAU,
})

function squareDance(pose: ArmPose, progress: number, amount: number): void {
  kneeBob(pose, hop(progress * Math.PI * BEATS) * 0.9 * amount * swell(progress, 0.08, 0.08))
  // Two claps over her head, between the skirt and the pirouette.
  const clap = hop((progress - 0.5) * Math.PI * BEATS) * amount * bell((progress - 0.47) / 0.15)
  pose.rightUpperArmY -= clap * 0.16
  pose.leftUpperArmY += clap * 0.16
}

/** The ring she goes round, the fire in its middle: wider away from the viewer than across the frame. */
export const RING = { x: 0.4, z: 0.6 }
const ROUND = [0.07, 0.93] as const
const RAMP = 0.16
/** Steady all the way round, with a soft start and a soft stop. */
function along(progress: number): number {
  const t = Math.max(0, Math.min(1, (progress - ROUND[0]) / (ROUND[1] - ROUND[0])))
  const ramp = (x: number) => (x * x) / (2 * RAMP * (1 - RAMP))
  if (t < RAMP) return ramp(t)
  if (t > 1 - RAMP) return 1 - ramp(1 - t)
  return (t - RAMP / 2) / (1 - RAMP)
}
/** Off her path (rad), always toward the viewer: nearer than the fire and behind it, her face is what shows. */
const OPEN_UP = 0.52
const roundTheFire: Walk = (progress) => {
  const angle = along(progress) * TAU
  const sideways = easePose((progress - ROUND[0]) / 0.14) * (1 - easePose((progress - 0.79) / 0.14))
  return {
    x: Math.sin(angle) * RING.x,
    z: (Math.cos(angle) - 1) * RING.z,
    turn: angle + (Math.PI / 2 - OPEN_UP * Math.cos(angle)) * sideways,
    spin: 0,
  }
}
function skip(pose: ArmPose, progress: number, amount: number): void {
  const beat = hop(progress * Math.PI * 12) * amount * swell(progress, 0.06, 0.08)
  pose.hipsY += beat * 0.02
  pose.headZ += Math.sin(progress * Math.PI * 12) * 0.05 * amount
  pose.chestX += beat * 0.02
}

export const JUNINA_EMOTES = {
  // Spins in her own clothes, stops in the dress, swishes it and thanks the public.
  'junina-dress': {
    seconds: 6,
    track: [
      [0.2, twirlUp],
      [0.44, twirlUp],
      [0.55, skirtHold],
      [0.62, skirtRight],
      [0.7, skirtLeft],
      [0.8, curtsy],
    ],
    life: swish,
    walk: showDress,
  },
  // Skirt right, skirt left, two claps, a pirouette and the bow to the partner.
  quadrilha: {
    seconds: 7.4,
    track: [
      [0.17, skirtRight],
      [0.23, skirtRight],
      [0.32, skirtLeft],
      [0.38, skirtLeft],
      [0.48, clapHigh],
      [0.58, clapHigh],
      [0.65, twirlUp],
      [0.74, twirlUp],
      [0.82, curtsy],
    ],
    life: squareDance,
    walk: sideToSide,
  },
  // Once round the fire, arms waving over her head.
  'bonfire-dance': {
    seconds: 7.4,
    track: [
      [0.16, armsRight],
      [0.28, armsLeft],
      [0.4, armsRight],
      [0.52, armsLeft],
      [0.64, armsRight],
      [0.76, armsLeft],
      [0.88, armsRight],
    ],
    life: skip,
    walk: roundTheFire,
  },
} satisfies Record<string, EmoteMove>
