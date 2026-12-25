/** Carnival and festa junina. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import { PANDEIRO_BEAT } from '../props/models-revelry'
import type { ArmPose } from '../vrm-body-rig'
import { hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const carnivalWide = arms(
  [-0.29, -0.2, 0.92, -0.28, 1.79, 0.03, -0.62, -0.33, 0.17],
  [-0.19, 0.07, -0.93, 0.03, -1.81, 0.41, -0.52, 0.33, -0.16],
  { rightGrip: 0.95, leftGrip: 0.95, chestX: -0.04 },
)
const carnivalRight = arms(
  [-0.03, 0.29, 0.06, 0.33, 2.28, -1.29, -0.9, -0.56, -0.41],
  [-0.19, 0.16, -0.91, 0.23, -1.36, 0.04, -0.7, -0.17, -0.14],
  { rightGrip: 0.95, leftGrip: 0.95, headZ: 0.08, spineZ: 0.07, chestX: -0.04 },
)
const carnivalLeft = arms(
  [-0.01, 0.07, 0.9, 0.73, 1.27, -0.78, -0.9, 0.18, 0.11],
  [-0.2, -0.28, -0.11, 0.49, -2.28, 1.29, -0.91, 0.56, 0.4],
  { rightGrip: 0.95, leftGrip: 0.95, headZ: -0.08, spineZ: -0.07, chestX: -0.04 },
)
const carnivalUp = arms(
  [0.01, 0.17, -0.28, 0.49, 2.36, -1.59, -0.9, -0.56, -0.43],
  [-0.24, -0.22, 0.24, 0.74, -2.43, 1.59, -0.9, 0.56, 0.46],
  { rightGrip: 0.95, leftGrip: 0.95, headX: -0.08, chestX: -0.07 },
)
const tambourinePlay = arms(
  [-0.54, 0.19, 1.2, 0.49, 1.72, -0.19, -0.42, -0.04, -0.16],
  [-0.12, -0.24, -1.05, 0.26, -1.64, 0.11, -0.53, 0, -0.01],
  { rightGrip: 0.1, leftGrip: 0.85, headZ: -0.07, spineZ: -0.05 },
)
const tambourineShake = arms(
  [0.08, -0.16, 0.38, 0.68, 1.91, 0.33, -0.64, 0.09, 0.42],
  [-0.31, -0.46, 0, 0.74, -2.42, 1.41, -0.9, 0.56, 0.46],
  { rightGrip: 0.6, leftGrip: 0.85, headZ: -0.1, chestX: -0.05, spineZ: -0.07 },
)
const fishingGameCast = arms(
  [-0.25, -0.2, 1.14, 0, 1.52, 0.33, -0.9, -0.42, -0.2],
  [0.35, 0.14, -0.94, 0.43, -1.79, 0.19, -0.61, 0.39, 0.17],
  { leftGrip: 0.35, rightGrip: 0.95, headX: 0.13, spineZ: -0.05 },
)
const fishingGamePull = arms(
  [-0.4, 0, 1.09, -0.09, 1.95, -0.06, -0.91, -0.52, -0.17],
  [0.34, 0.11, -0.86, 0.47, -1.79, 0.19, -0.72, 0.35, 0.25],
  { leftGrip: 0.35, rightGrip: 0.95, headX: -0.04, chestX: -0.07, spineZ: -0.05 },
)
const fishingGameProud = arms(
  [-0.12, 0.19, 1.05, -0.27, 1.69, 0.01, -0.9, -0.22, -0.01],
  [-0.48, 0.18, -0.7, -0.07, -2.28, -0.04, 0.15, -0.02, 0.31],
  { rightGrip: 0.95, leftGrip: 1, headZ: -0.09, spineZ: -0.06 },
)
const bonfireWarm = arms(
  [-0.24, 0.32, 0.93, -0.07, 1.21, 0.08, 0.89, -0.28, -0.47],
  [-0.53, -0.38, -1.17, 0.29, -1.25, -0.07, 0.9, 0.21, 0.38],
  { rightGrip: 0.1, leftGrip: 0.1, headY: -0.14, headX: 0.08, spineY: -0.1, spineZ: 0.03 },
)
const bonfireOpen = arms(
  [-0.32, 0.3, 0.99, 0.11, 1.92, -0.13, -0.13, 0.28, -0.26],
  [-0.33, -0.29, -0.98, 0.43, -1.95, 0.41, -0.03, -0.28, 0.27],
  { rightGrip: 0.05, leftGrip: 0.05, headZ: -0.06, spineZ: -0.04 },
)
const CARNIVAL_SECONDS = 6.4
/** Samba: the hips cross on every beat, the knees never lock and the chest stays proud. */
function samba(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * CARNIVAL_SECONDS * Math.PI * 2
  const step = Math.sin(beat) * amount
  pose.spineZ -= step * 0.12
  pose.headZ += step * 0.05
  pose.hipsY -= hop(beat) * 0.012 * amount
  pose.leftUpperLegX -= (0.5 + 0.5 * Math.sin(beat)) * 0.12 * amount
  pose.leftLowerLegX += (0.5 + 0.5 * Math.sin(beat)) * 0.2 * amount
  pose.rightUpperLegX -= (0.5 - 0.5 * Math.sin(beat)) * 0.12 * amount
  pose.rightLowerLegX += (0.5 - 0.5 * Math.sin(beat)) * 0.2 * amount
  pose.rightHandZ += Math.sin(beat * 2) * 0.1 * amount
  pose.leftHandZ += Math.sin(beat * 2) * 0.1 * amount
}

const TAMBOURINE_SECONDS = 5.6
/** The palm meets the skin on the beat; the last bars are all wrist. */
function slapSkin(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * TAMBOURINE_SECONDS * PANDEIRO_BEAT * Math.PI
  const playing = amount * (1 - swell(progress, 0.52, 0.08))
  const away = Math.sin(beat) ** 2
  pose.rightUpperArmY -= away * 0.12 * playing
  pose.rightHandY -= away * 0.16 * playing
  const shake = amount * swell(progress, 0.62, 0.08)
  pose.leftHandX += Math.sin(progress * TAMBOURINE_SECONDS * Math.PI * 9) * 0.1 * shake
  pose.spineZ += Math.sin(beat / 2) * 0.05 * amount
  kneeBob(pose, away * amount * 0.8)
}

const REEL: Keyframes = [
  [0.36, 0],
  [0.41, 1],
  [0.45, 0.2],
  [0.49, 1],
  [0.56, 0],
]
/** Two tugs on the line before she strikes. */
function reelIn(pose: ArmPose, progress: number, amount: number): void {
  const tug = sampleKeys(REEL, progress) * amount
  pose.rightLowerArm -= tug * 0.12
  pose.chestX += tug * 0.04
  kneeBob(pose, tug * 0.5 + hop((progress - 0.7) * Math.PI * 9) * amount * swell(progress, 0.7, 0.08))
}

const BONFIRE_SECONDS = 6.8
/** Warms her hands, then claps and hops to the accordion. */
function claps(pose: ArmPose, progress: number, amount: number): void {
  const dance = amount * swell(progress, 0.42, 0.1)
  const beat = progress * BONFIRE_SECONDS * Math.PI * 1.7
  const close = Math.cos(beat) ** 4
  pose.rightUpperArmY += close * 0.3 * dance
  pose.leftUpperArmY -= close * 0.3 * dance
  pose.spineZ += Math.sin(beat) * 0.07 * dance
  pose.headZ -= Math.sin(beat) * 0.06 * dance
  kneeBob(pose, hop(beat) * dance)
  const warm = amount * (1 - swell(progress, 0.36, 0.08))
  pose.rightHandX += Math.sin(progress * Math.PI * 14) * 0.05 * warm
  pose.leftHandX += Math.sin(progress * Math.PI * 14 + 1) * 0.05 * warm
}

export const REVELRY_EMOTES = {
  // Two plume fans, samba on the feet, and serpentines at the end.
  carnival: {
    seconds: CARNIVAL_SECONDS,
    track: [
      [0.2, carnivalWide],
      [0.3, carnivalRight],
      [0.42, carnivalLeft],
      [0.54, carnivalRight],
      [0.64, carnivalUp],
    ],
    life: samba,
  },
  // Plays the pandeiro on the skin, then shakes it overhead.
  tambourine: {
    seconds: TAMBOURINE_SECONDS,
    track: [
      [0.52, tambourinePlay],
      [0.64, tambourineShake],
    ],
    life: slapSkin,
  },
  // Waits for the bite and lands a paper fish.
  'fishing-game': {
    seconds: 6.2,
    track: [
      [0.46, fishingGameCast],
      [0.56, fishingGamePull],
      [0.6, fishingGamePull],
      [0.7, fishingGameProud],
    ],
    life: reelIn,
  },
  // Festa junina: a bonfire beside her and flags overhead.
  bonfire: {
    seconds: BONFIRE_SECONDS,
    track: [
      [0.34, bonfireWarm],
      [0.46, bonfireOpen],
    ],
    life: claps,
  },
} satisfies Record<string, EmoteMove>
