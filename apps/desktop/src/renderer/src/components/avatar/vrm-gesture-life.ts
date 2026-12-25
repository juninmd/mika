/**
 * What separates a gesture from a pose switch. Joints do not leave and arrive together: the head and
 * torso go first, the arm swings from the shoulder down, the fingers finish, and one hand leads the
 * other. A held pose keeps moving a little, and a raised arm takes the shoulder and the torso with it.
 */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { ArmPose } from './vrm-body-rig'
import { bell } from './vrm-keyframes'
import { drift } from './vrm-organic'

const LAG_BY_JOINT: readonly (readonly [RegExp, number])[] = [
  [/^head/, -0.035],
  [/^(chest|spine)/, -0.02],
  [/Shoulder$/, -0.01],
  [/LowerArm/, 0.02],
  [/Hand/, 0.04],
  [/Grip|Peace|Thumb/, 0.05],
]
/** She is right-handed: in a two-handed gesture the left arm follows by this much of the gesture. */
const FOLLOWING_HAND_LAG = 0.018

/** When this joint moves relative to the shoulder, in gesture progress. */
export function jointLag(key: keyof ArmPose): number {
  const joint = LAG_BY_JOINT.find(([pattern]) => pattern.test(key))?.[1] ?? 0
  return joint + (/^left(Upper|Lower)Arm|^leftHand/.test(key) ? FOLLOWING_HAND_LAG : 0)
}

/** Gestures where a hand rests on the face, the body or the other hand: a loose arm would go through it. */
const CONTACT = new Set<VrmBodyAction>([
  'laugh',
  'facepalm',
  'whisper',
  'gasp',
  'yawn',
  'drink',
  'heart',
  'relaxed',
  'clap',
  'doze',
  'reading',
  'focus',
  'sitting',
  'bounce',
  'bow',
  'shy',
  'thinking',
  'senbonzakura',
  'air-guitar',
  'snowball',
  'paint-splash',
  'confetti-cannon',
  'blow-kiss',
  'soap-bubbles',
  'open-gift',
  'sing',
])

/** How far past the pose the swing carries before it settles, as a share of the travel. */
export function overshoot(action: VrmBodyAction, progress: number, lag: number): number {
  return (CONTACT.has(action) ? 0.01 : 0.045) * bell((progress - 0.25 - lag) / 0.2)
}

interface Sway {
  key: keyof ArmPose
  amplitude: number
  arm: boolean
  seed: number
}
const sway = (key: keyof ArmPose, amplitude: number, seed: number): Sway => ({
  key,
  amplitude,
  arm: /Arm|Hand/.test(key),
  seed,
})
const HOLD_SWAY: readonly Sway[] = [
  sway('leftUpperArm', 0.03, 51),
  sway('rightUpperArm', 0.03, 52),
  sway('leftUpperArmX', 0.03, 53),
  sway('rightUpperArmX', 0.03, 54),
  sway('leftLowerArmY', 0.045, 55),
  sway('rightLowerArmY', 0.045, 56),
  sway('leftHandZ', 0.06, 57),
  sway('rightHandZ', 0.06, 58),
  sway('leftHandX', 0.05, 59),
  sway('rightHandX', 0.05, 60),
  sway('leftGrip', 0.03, 61),
  sway('rightGrip', 0.03, 62),
  sway('spineZ', 0.02, 63),
  sway('spineY', 0.03, 64),
  sway('headZ', 0.03, 65),
  sway('headY', 0.035, 66),
]

/** Nobody holds a pose like a statue, and no two takes of a gesture match: `t` comes from another take. */
export function addHoldSway(pose: ArmPose, action: VrmBodyAction, t: number, amount: number): void {
  // The robot dance is the one place where dead still between moves is the joke.
  if (action === 'robot') return
  const armShare = CONTACT.has(action) ? 0.35 : 1
  for (const { key, amplitude, arm, seed } of HOLD_SWAY) {
    pose[key] += drift(t, 0.75, seed) * amplitude * amount * (arm ? armShare : 1)
  }
}

/** Past this lift (rad from horizontal) the shoulder blade joins the arm. */
const BLADE_FROM = -0.5

/** Arms never move alone: raising one lifts its shoulder, reaching with one turns the chest after it. */
export function coupleBody(pose: ArmPose): void {
  const left = Math.max(0, pose.leftUpperArm - BLADE_FROM) * 0.22
  const right = Math.max(0, -pose.rightUpperArm - BLADE_FROM) * 0.22
  pose.leftShoulder += left
  pose.rightShoulder += right
  pose.leftUpperArm -= left * 0.6
  pose.rightUpperArm += right * 0.6
  pose.spineY += (pose.leftUpperArmX - pose.rightUpperArmX) * 0.07
  pose.spineZ += (left - right) * 0.15
}
