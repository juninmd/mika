/**
 * Always-on ambient motion, added on top of every pose: weight moving from leg to leg, posture shifts,
 * breathing, a head that stays level over a moving torso, and arms and fingers that hang from it.
 */
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import type { FidgetOffsets } from './vrm-fidget'
import { breathAt, drift, settle, standingLeg } from './vrm-organic'

export interface IdleMotion {
  spineZ: number
  spineY: number
  chestX: number
  headX: number
  headY: number
  headZ: number
  hipsY: number
  hipsZ: number
  /** Shoulders rising with the breath (rad). */
  shoulders: number
  /** Arms left hanging as the torso leans (rad). */
  armSwing: number
  leftForearm: number
  rightForearm: number
  /** Pelvis turn (rad) and shift (m) over planted feet (`vrm-foot-plant.ts`), on the model root. */
  bodyTurn: number
  bodyShift: number
  bodyBob: number
}

/** The arms answer the torso this much later: they are carried, not driven. */
const ARM_LAG_SEC = 0.28

const spineLean = (t: number) => -standingLeg(t, 6.5, 1) * 0.04 + drift(t, 0.45, 2) * 0.012

export function idleMotion(t: number): IdleMotion {
  const leg = standingLeg(t, 6.5, 1)
  const breath = breathAt(t)
  const spineZ = spineLean(t)
  const spineY = settle(t, 5.2, 3) * 0.05 + drift(t, 0.6, 4) * 0.01
  return {
    spineZ,
    spineY,
    chestX: 0.02 - breath * 0.045 + drift(t, 0.5, 5) * 0.008,
    // The head keeps the eyes level: it gives back half of what the torso leans.
    headX: settle(t, 4.6, 6) * 0.034 + drift(t, 0.8, 7) * 0.02 + breath * 0.012,
    headY: settle(t, 3.7, 8) * 0.105 + drift(t, 0.7, 9) * 0.026 - spineY * 0.4,
    headZ: settle(t, 5.4, 10) * 0.095 + drift(t, 0.6, 11) * 0.018 - spineZ * 0.5,
    hipsY: settle(t, 7.3, 12) * 0.03,
    hipsZ: leg * 0.022,
    shoulders: breath * 0.035 + drift(t, 0.4, 13) * 0.008,
    armSwing: spineLean(t - ARM_LAG_SEC),
    leftForearm: settle(t, 6.1, 14) * 0.05 + drift(t, 0.8, 15) * 0.035,
    rightForearm: settle(t, 5.7, 16) * 0.05 + drift(t, 0.75, 17) * 0.035,
    bodyTurn: settle(t, 8.3, 18) * 0.08 + drift(t, 0.3, 19) * 0.015,
    bodyShift: leg * 0.02 + drift(t, 0.35, 20) * 0.003,
    bodyBob: -Math.abs(leg) * 0.003,
  }
}

type Humanoid = VRM['humanoid']

function add(humanoid: Humanoid, bone: VRMHumanBoneName, x: number, y: number, z: number): void {
  const node = humanoid.getNormalizedBoneNode(bone)
  if (!node) return
  node.rotation.x += x
  node.rotation.y += y
  node.rotation.z += z
}

/** Adds the motion over whatever pose the frame already wrote; `weight` fades it under actions. */
export function applyIdleMotion(humanoid: Humanoid, m: IdleMotion, weight: number): void {
  const w = weight
  add(humanoid, 'hips', 0, m.hipsY * w, m.hipsZ * w)
  add(humanoid, 'spine', 0, m.spineY * w, m.spineZ * w)
  add(humanoid, 'chest', m.chestX * w, 0, 0)
  add(humanoid, 'head', m.headX * w, m.headY * w, m.headZ * w)
  add(humanoid, 'leftShoulder', 0, 0, m.shoulders * w)
  add(humanoid, 'rightShoulder', 0, 0, -m.shoulders * w)
  // Undoing the lean keeps the arms vertical, and the raised shoulder does not lift the whole arm.
  add(humanoid, 'leftUpperArm', 0, 0, (-m.armSwing - m.shoulders * 0.7) * w)
  add(humanoid, 'rightUpperArm', 0, 0, (-m.armSwing + m.shoulders * 0.7) * w)
  add(humanoid, 'leftLowerArm', 0, -m.leftForearm * w, -Math.abs(m.leftForearm) * 0.6 * w)
  add(humanoid, 'rightLowerArm', 0, m.rightForearm * w, Math.abs(m.rightForearm) * 0.6 * w)
}

export function applyFidget(humanoid: Humanoid, o: FidgetOffsets): void {
  add(humanoid, 'head', o.headX, o.headY, o.headZ)
  add(humanoid, 'spine', 0, 0, o.spineZ)
  add(humanoid, 'chest', o.chestX, 0, 0)
  add(humanoid, 'leftHand', o.leftHandX, 0, o.leftHandZ)
  add(humanoid, 'rightHand', o.rightHandX, 0, o.rightHandZ)
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const
const FINGER_BONES = (['left', 'right'] as const).flatMap((side, s) =>
  FINGERS.map((finger, i) => ({
    proximal: `${side}${finger}Proximal` as VRMHumanBoneName,
    middle: `${side}${finger}Intermediate` as VRMHumanBoneName,
    sign: side === 'left' ? -1 : 1,
    seed: 30 + s * 10 + i,
  })),
)

/** Each finger opens and closes a touch on its own clock: four fingers in lockstep are a glove. */
export function applyFingerLife(humanoid: Humanoid, t: number, weight: number): void {
  for (const { proximal, middle, sign, seed } of FINGER_BONES) {
    const curl = (settle(t, 4.4, seed) * 0.07 + drift(t, 0.6, seed + 0.5) * 0.03) * sign * weight
    add(humanoid, proximal, 0, 0, curl)
    add(humanoid, middle, 0, 0, curl * 0.8)
  }
}
