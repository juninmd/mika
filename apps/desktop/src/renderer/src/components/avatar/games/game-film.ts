/** Directs a game scene: poses in seconds instead of progress, with travel times no joint can jerk through. */
import type { EmoteMove } from '../emotes/emote-track'
import type { ArmPose } from '../vrm-body-rig'
import { bell, easePose, hop } from '../vrm-keyframes'

type Pose = Partial<ArmPose>
/** What keeps moving over the poses; `t` in seconds. */
export type Life = (pose: ArmPose, t: number, amount: number) => void
/** Metres to the side, a pirouette, metres off the floor. */
interface Steps {
  x?: number
  spin?: number
  lift?: number
}
/** `[pose, seconds she holds it]`. */
export type Beat = readonly [Pose, number]

export interface Film extends EmoteMove {
  /** Progress at which she reaches the nth beat. */
  at: (beat: number) => number
  /** Second at which she reaches the nth beat. */
  second: (beat: number) => number
  /** Progress at which she starts to leave the nth beat: time to put its prop away. */
  left: (beat: number) => number
}

/** She needs this long to step into the scene and out of it, whatever its length. */
export const SCENE_EASE_SEC = 4
/** The first pose is complete here; the last one starts to leave this long before the end. */
export const SCENE_IN = 1.25
const SCENE_OUT = 1.2
/** Seconds per radian of the joint that travels the most, and never less than the floor. */
const PACE = 0.31
const QUICKEST = 0.36

function travel(from: Pose, to: Pose): number {
  const turns = Object.keys({ ...from, ...to }).map((key) => {
    const joint = key as keyof ArmPose
    return Math.abs((to[joint] ?? 0) - (from[joint] ?? 0))
  })
  return Math.max(QUICKEST, Math.max(...turns) * PACE)
}

export function film(
  beats: readonly Beat[],
  /** Told when she reaches each beat, for what must fall on one of them. */
  life: (second: (beat: number) => number) => readonly Life[] = () => [],
  steps?: (t: number, second: (beat: number) => number) => Steps,
): Film {
  const arrivals: number[] = []
  const keys: [number, Pose][] = []
  let now = SCENE_IN
  beats.forEach(([pose, hold], i) => {
    if (i > 0) now += travel(beats[i - 1][0], pose)
    arrivals.push(now)
    keys.push([now, pose])
    now += hold
    keys.push([now, pose])
  })
  const seconds = now + SCENE_OUT
  const second = (beat: number) => arrivals[beat]
  const acts = life(second)
  return {
    seconds,
    ease: SCENE_EASE_SEC,
    track: keys.map(([at, pose]) => [at / seconds, pose]),
    life: (pose, progress, amount) => {
      for (const act of acts) act(pose, progress * seconds, amount)
    },
    ...(steps && {
      walk: (progress: number) => {
        const { x = 0, spin = 0 } = steps(progress * seconds, second)
        return { x, z: 0, turn: 0, spin }
      },
      leap: (progress: number) => steps(progress * seconds, second).lift ?? 0,
    }),
    second,
    at: (beat) => second(beat) / seconds,
    left: (beat) => (second(beat) + beats[beat][1]) / seconds + 0.03,
  }
}

/** The same few beats, over and over. */
export const loop = (beats: readonly Beat[], times: number): Beat[] => Array.from({ length: times }, () => beats).flat()

/** Grows from nothing between two seconds and fades before another two: rhythm never starts at full speed. */
const during = (t: number, from: number, to: number): number =>
  easePose((t - from) / 0.6) * (1 - easePose((t - to + 0.6) / 0.6))

/** Runs on the spot while the world scrolls past her; `arms` 0 keeps what she holds with both hands still. */
export const run =
  (from: number, to: number, pace = 1.5, lift = 0.85, arms = 1): Life =>
  (pose, t, amount) => {
    const running = amount * during(t, from, to)
    const phase = t * Math.PI * pace
    const [right, left] = [hop(phase), hop(phase + Math.PI / 2)]
    pose.rightUpperLegX -= right * lift * running
    pose.rightLowerLegX += right * lift * 1.25 * running
    pose.leftUpperLegX -= left * lift * running
    pose.leftLowerLegX += left * lift * 1.25 * running
    const swing = (right - left) * running
    pose.rightUpperArmX += swing * 0.32 * arms
    pose.leftUpperArmX -= swing * 0.32 * arms
    pose.spineY += swing * 0.09
    pose.chestX += 0.05 * running
  }

/** Knees give on the beat. */
export const bounce =
  (rate = 1, depth = 0.8): Life =>
  (pose, t, amount) => {
    const bob = hop(t * Math.PI * rate) * depth * amount
    pose.leftUpperLegX -= bob * 0.09
    pose.rightUpperLegX -= bob * 0.09
    pose.leftLowerLegX += bob * 0.15
    pose.rightLowerLegX += bob * 0.15
    pose.hipsY -= bob * 0.025
  }

/** Lower for a while: behind cover, sneaking, landing. */
export const crouch =
  (from: number, to: number, depth = 0.5): Life =>
  (pose, t, amount) => {
    const low = during(t, from, to) * depth * amount
    for (const side of ['left', 'right'] as const) {
      pose[`${side}UpperLegX`] -= low
      pose[`${side}LowerLegX`] += low * 1.6
    }
    pose.hipsY -= low * 0.13
    pose.chestX += low * 0.18
  }

/** Each shot kicks the shoulders back. */
export const recoil =
  (shots: readonly number[], kick = 1): Life =>
  (pose, t, amount) => {
    let blow = 0
    for (const shot of shots) blow += bell((t - shot + 0.03) / 0.26)
    pose.chestX -= blow * 0.035 * kick * amount
    pose.headX -= blow * 0.03 * kick * amount
    pose.rightUpperArmX -= blow * 0.07 * kick * amount
    pose.leftUpperArmX -= blow * 0.07 * kick * amount
  }

export const lookAround =
  (range = 0.3, rate = 0.45): Life =>
  (pose, t, amount) => {
    pose.headY += Math.sin((t - SCENE_IN) * Math.PI * 2 * rate) * range * amount
    pose.spineY -= Math.sin((t - SCENE_IN) * Math.PI * 2 * rate) * range * 0.2 * amount
  }

export const sway =
  (rate = 0.6, lean = 0.06): Life =>
  (pose, t, amount) => {
    const side = Math.sin(t * Math.PI * 2 * rate) * amount
    pose.spineZ += side * lean
    pose.headZ -= side * lean * 1.2
  }

/** Fear, cold or an engine under her. */
export const shiver =
  (from: number, to: number, strength = 1): Life =>
  (pose, t, amount) => {
    const shake = Math.sin(t * 46) * during(t, from, to) * strength * amount
    pose.spineZ += shake * 0.012
    pose.headZ -= shake * 0.016
    pose.leftShoulder += shake * 0.012
    pose.rightShoulder -= shake * 0.012
  }

/** Quick fingers: buttons, keys, a trigger. */
export const tapping =
  (rate = 3.2, reach = 1): Life =>
  (pose, t, amount) => {
    const phase = t * Math.PI * rate
    pose.rightHandX += (hop(phase) - 0.5) * 0.16 * reach * amount
    pose.leftHandX += (hop(phase + 1.1) - 0.5) * 0.16 * reach * amount
    pose.rightGrip += (hop(phase) - 0.5) * 0.12 * reach * amount
    pose.leftGrip += (hop(phase + 1.1) - 0.5) * 0.12 * reach * amount
  }

/** Off the floor at these seconds, `[second, height, seconds in the air]`; she bends into it and lands soft. */
export type Leap = readonly [number, number, number]
const CROUCH_SEC = 0.36

export const leapLift = (leaps: readonly Leap[], t: number): number => {
  let lift = 0
  for (const [at, height, air] of leaps) {
    const s = (t - at) / air
    if (s > 0 && s < 1) lift += height * 4 * s * (1 - s)
  }
  return lift
}

/** The walk of a scene that only jumps. */
export const jumper =
  (leaps: readonly Leap[]) =>
  (t: number): Steps => ({ lift: leapLift(leaps, t) })

export const leapLegs =
  (leaps: readonly Leap[]): Life =>
  (pose, t, amount) => {
    let bend = 0
    for (const [at, , air] of leaps) {
      bend += bell((t - at + CROUCH_SEC) / (CROUCH_SEC * 1.3)) + bell((t - at - air + 0.1) / (CROUCH_SEC * 1.3))
      const tuck = bell((t - at) / air) * amount
      pose.rightUpperLegX -= tuck * 0.55
      pose.rightLowerLegX += tuck * 0.9
      pose.leftUpperLegX -= tuck * 0.15
      pose.leftLowerLegX += tuck * 0.4
    }
    const low = bend * 0.3 * amount
    for (const side of ['left', 'right'] as const) {
      pose[`${side}UpperLegX`] -= low
      pose[`${side}LowerLegX`] += low * 1.6
    }
    pose.hipsY -= low * 0.13
  }

/** One whole turn on the balls of her feet. */
export const pirouette = (t: number, at: number, seconds = 0.9): number => easePose((t - at) / seconds) * Math.PI * 2

/** Off to one side and back, `[from second, to second, metres]`. */
export const sidestep = (t: number, moves: readonly (readonly [number, number, number])[]): number => {
  let x = 0
  for (const [from, to, metres] of moves) x += metres * easePose((t - from) / 0.45) * (1 - easePose((t - to) / 0.45))
  return x
}
