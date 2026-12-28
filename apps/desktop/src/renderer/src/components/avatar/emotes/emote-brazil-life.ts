/** Prayer, dentist, football, kite and berimbau. Arm angles are solved by IK: keep the nine of an arm together. */
import { BERIMBAU_BEAT } from '../props/models-berimbau'
import { snap, TOUCHES, TUGS } from '../props/models-brazil-life'
import type { ArmPose } from '../vrm-body-rig'
import { bell, easePose, hop, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const prayHands = arms(
  [0.07, 0.52, 0.91, -0.36, 2.05, 0.62, 0.24, 0.56, -1],
  [0.27, -0.56, -0.77, -0.64, -2.13, -0.68, 0.16, -0.6, 1.01],
  { rightGrip: 0, leftGrip: 0, headX: 0.3, chestX: 0.05, spineZ: 0 },
)
const prayLook = arms(
  [-0.02, 0.51, 0.98, -0.33, 2.06, 0.58, 0.25, 0.6, -1],
  [0.22, -0.57, -0.74, -0.66, -2.19, -0.67, 0.03, -0.6, 1],
  { rightGrip: 0, leftGrip: 0, headX: -0.12, chestX: -0.03, headZ: 0.05, spineZ: 0 },
)
const mouthCover = arms(
  [-0.2, 0.44, 0.95, 0.83, 2.75, -0.63, -0.43, -0.27, 0.26],
  [0.6, -0.94, -0.38, -0.12, -2.6, 0.62, -0.6, 0.21, -0.33],
  { rightGrip: 0.12, leftGrip: 0.12, headX: 0.05, chestX: -0.07, leftShoulder: 0.1, rightShoulder: 0.1, spineZ: 0 },
)
const stopHands = arms(
  [-0.1, 0.7, 0.85, 0.72, 1.4, -1.15, 0.58, -0.18, -0.89],
  [0.41, -1.1, -0.62, 0.19, -1.1, 1.37, 0.38, 0.04, 0.73],
  { rightGrip: 0, leftGrip: 0, headX: 0.03, chestX: -0.1, leftShoulder: 0.09, rightShoulder: 0.09, spineZ: 0 },
)
const phew = arms(
  [-0.6, 0.42, -0.12, 0.12, 2.06, -0.53, 0.18, 0.45, 0.01],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.15, leftGrip: 0.35, headX: -0.05, headZ: 0.1, spineZ: -0.06 },
)
const balance = arms(
  [0.56, 0.94, 1.17, -0.56, 0.36, -1.37, -0.21, -0.07, -0.22],
  [0.6, -1.26, -1.04, -0.84, -0.25, 1.71, 0.08, 0.41, -0.06],
  { rightGrip: 0.15, leftGrip: 0.15, headX: 0.2, chestX: 0.02 },
)
const ballHold = arms(
  [0.16, 0.31, 0.88, -0.13, 1.89, 0.13, -0.48, -0.03, -0.39],
  [0.19, -0.5, -1.19, -0.25, -1.97, 0.16, -0.11, 0.45, 0.14],
  { rightGrip: 0.08, leftGrip: 0.08, headZ: -0.08, spineZ: -0.05 },
)
const kiteLow = arms(
  [-1.6, -0.49, 0.22, -0.45, 0.58, 2.05, -0.41, -0.26, -0.02],
  [0.33, -0.6, -1.08, 0.42, -1.89, 0.7, -0.01, 0.35, 0.03],
  { rightGrip: 0.9, leftGrip: 0.6, headX: -0.1, headY: -0.22, headZ: 0.06, spineZ: -0.04, chestX: -0.05 },
)
const kitePull = arms(
  [-1.26, -0.88, -0.11, -0.53, 0.59, 2.09, 0.09, -0.24, 0.37],
  [0.34, -0.59, -1.05, 0.41, -1.89, 0.7, -0.09, 0.21, 0.08],
  { rightGrip: 0.9, leftGrip: 0.6, headX: -0.14, headY: -0.22, headZ: 0.08, spineZ: 0, chestX: -0.09 },
)
const berimbau = arms(
  [-0.35, -0.82, 1.26, 0.37, 2.04, 0.6, 0.66, -0.32, 0],
  [0.31, -0.38, -1.01, 0.54, -1.85, 0.85, -0.28, -0.03, -0.12],
  { rightGrip: 0.85, leftGrip: 0.7, headX: 0.06, headZ: -0.08, spineZ: -0.05 },
)

/** Slow, deep breaths. */
function breathe(pose: ArmPose, progress: number, amount: number): void {
  const breath = hop(progress * Math.PI * 3) * amount
  pose.chestX -= breath * 0.035
  pose.headX += breath * 0.02
}

/** Shakes her head at every advance of the drill, and shivers all along. */
function terrified(pose: ArmPose, progress: number, amount: number): void {
  const fear = amount * swell(progress, 0.1, 0.1) * (1 - swell(progress, 0.6, 0.08))
  const shiver = Math.sin(progress * Math.PI * 92) * fear
  pose.spineZ += shiver * 0.008
  pose.headZ += shiver * 0.01
  pose.headY += Math.sin(progress * Math.PI * 22) * 0.2 * amount * bell((progress - 0.2) / 0.4)
  kneeBob(pose, 1.1 * fear + shiver * 0.12)
  // The sigh of relief once they are gone.
  pose.chestX -= bell((progress - 0.72) / 0.18) * 0.07 * amount
}

const KICK_WIDE = 0.13
function kick(pose: ArmPose, side: 'left' | 'right', lift: number): void {
  pose[`${side}UpperLegX`] -= lift * 0.78
  pose[`${side}LowerLegX`] += lift * 0.5
}
/** Three touches with her feet, one with her head; the ball flies on the same clock (`TOUCHES`). */
function keepUp(pose: ArmPose, progress: number, amount: number): void {
  const [first, second, third, header, held] = TOUCHES.map(([when]) => when)
  kick(pose, 'right', (snap(progress, first, KICK_WIDE) + snap(progress, third, KICK_WIDE)) * amount)
  kick(pose, 'left', snap(progress, second, KICK_WIDE) * amount)
  const waiting = easePose((progress - third) / 0.07) * (1 - easePose((progress - header) / 0.1))
  pose.headX -= waiting * 0.36 * amount
  pose.chestX -= waiting * 0.05 * amount
  kneeBob(pose, (bell((progress - header + 0.09) / 0.1) + bell((progress - held + 0.02) / 0.12)) * amount)
}

/** Leans back into every tug on the line. */
function flying(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin(progress * Math.PI * 5) * amount
  pose.spineZ += sway * 0.025
  pose.leftLowerArmX += Math.sin(progress * Math.PI * 26) * 0.05 * amount * swell(progress, 0.36, 0.06)
}

const BERIMBAU_SEC = 6
/** The stick bounces off the string on the beat, and the ginga rocks her under it. */
function strike(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * BERIMBAU_SEC * BERIMBAU_BEAT * Math.PI
  const playing = amount * swell(progress, 0.2, 0.06)
  pose.rightLowerArmY += (0.5 - hop(beat + Math.PI / 2)) * 0.16 * playing
  pose.rightHandZ += (0.5 - hop(beat + Math.PI / 2)) * 0.2 * playing
  const ginga = Math.sin(beat / 3) * amount
  pose.spineZ += ginga * 0.035
  pose.headZ -= ginga * 0.05
  kneeBob(pose, hop(beat / 3) * 0.8 * amount)
}

export const BRAZIL_LIFE_EMOTES = {
  // Head down and eyes closed (`vrm-action-face.ts`), then she looks up, lighter.
  pray: {
    seconds: 6.6,
    track: [
      [0.24, prayHands],
      [0.62, prayHands],
      [0.74, prayLook],
    ],
    life: breathe,
  },
  // Covers her mouth while the drill closes in, pushes it away, and wipes her forehead.
  'dentist-fear': {
    seconds: 6.4,
    track: [
      [0.2, mouthCover],
      [0.5, mouthCover],
      [0.59, stopHands],
      [0.64, stopHands],
      [0.75, phew],
    ],
    life: terrified,
  },
  // Embaixadinhas: foot, foot, foot, head, and she catches it.
  football: {
    seconds: 6.2,
    track: [
      [0.12, balance],
      [0.62, balance],
      [0.72, ballHold],
    ],
    life: keepUp,
  },
  // Lets the line out, then tugs it three times to climb.
  kite: {
    seconds: 6.4,
    track: [
      [0.22, kiteLow],
      [TUGS[0], kiteLow],
      [TUGS[0] + 0.06, kitePull],
      [TUGS[1], kiteLow],
      [TUGS[1] + 0.06, kitePull],
      [TUGS[2], kiteLow],
      [TUGS[2] + 0.06, kitePull],
      [0.84, kiteLow],
    ],
    life: flying,
  },
  berimbau: { seconds: BERIMBAU_SEC, track: [[0, berimbau]], life: strike },
} satisfies Record<string, EmoteMove>
