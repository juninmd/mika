/** An emote is a short film: named poses on a timeline, plus what keeps moving on top of them. */
import type { Performance } from '../vrm-body-moves'
import type { ArmPose } from '../vrm-body-rig'
import { type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import type { Walk } from '../vrm-walk'

type Pose = Partial<ArmPose>

export interface EmoteMove {
  seconds: number
  /** `[progress, pose]`: she eases from one to the next and holds the last one until the gesture releases. */
  track: readonly (readonly [number, Pose])[]
  life?: Performance
  /** Where it takes her; it starts and ends at her spot. */
  walk?: Walk
  /** Metres off the floor, both feet at once; it starts and ends at 0. */
  leap?: (progress: number) => number
  /** Seconds she takes to come in and out are a share of this instead of the whole emote. */
  ease?: number
}

/** Shoulder, elbow and wrist of one arm (x, y, z each), solved by IK on Mika's own skeleton. */
type ArmAngles = readonly [number, number, number, number, number, number, number, number, number]

export function arms(right: ArmAngles, left: ArmAngles, rest: Pose = {}): Pose {
  return {
    rightUpperArmX: right[0],
    rightUpperArmY: right[1],
    rightUpperArm: right[2],
    rightLowerArmX: right[3],
    rightLowerArmY: right[4],
    rightLowerArm: right[5],
    rightHandX: right[6],
    rightHandY: right[7],
    rightHandZ: right[8],
    leftUpperArmX: left[0],
    leftUpperArmY: left[1],
    leftUpperArm: left[2],
    leftLowerArmX: left[3],
    leftLowerArmY: left[4],
    leftLowerArm: left[5],
    leftHandX: left[6],
    leftHandY: left[7],
    leftHandZ: left[8],
    ...rest,
  }
}

/** The first pose is the gesture's base; the performance adds the way from it to the following ones. */
export function trackPerformance({ track, life }: EmoteMove, rest: Readonly<ArmPose>): Performance {
  const base = track[0][1]
  const keys = [...new Set(track.flatMap(([, pose]) => Object.keys(pose)))] as (keyof ArmPose)[]
  const channels = keys.map((key): [keyof ArmPose, Keyframes] => {
    const from = base[key] ?? rest[key]
    return [key, track.map(([at, pose]) => [at, (pose[key] ?? rest[key]) - from])]
  })
  return (pose, progress, amount) => {
    for (const [key, travel] of channels) pose[key] += sampleKeys(travel, progress) * amount
    life?.(pose, progress, amount)
  }
}

/** 0 → 1 after `from`, back to 0 by `to`: how much of a rub, a sway or a laugh is on. */
export const during = (progress: number, from: number, to: number): number =>
  swell(progress, from, 0.05) * (1 - swell(progress, to - 0.05, 0.05))

/** Knees give on the beat; small on purpose, a deep bend pushes the thighs through the skirt. */
export function kneeBob(pose: ArmPose, bob: number): void {
  pose.leftUpperLegX -= bob * 0.09
  pose.rightUpperLegX -= bob * 0.09
  pose.leftLowerLegX += bob * 0.15
  pose.rightLowerLegX += bob * 0.15
  pose.hipsY -= bob * 0.025
}
