import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { ARM_REST, type ArmPose } from './vrm-body-rig'
import { type GazeDriver, headAnglesToward, NECK_SHARE } from './vrm-gaze'
import type { GlanceDriver } from './vrm-glance'
import { bell, easePose } from './vrm-keyframes'
import type { VrmWalk } from './vrm-walk'

type Humanoid = VRM['humanoid']

/**
 * Every arm bone is written on all three axes: IK (the katana grip) and clips leave whole
 * quaternions behind, and an axis nobody resets would carry them into every later frame.
 */
export function writeArmPose(vrm: VRM, pose: ArmPose): void {
  const humanoid = vrm.humanoid
  if (!humanoid) return
  humanoid
    .getNormalizedBoneNode('leftUpperArm')
    ?.rotation.set(pose.leftUpperArmX, pose.leftUpperArmY, pose.leftUpperArm)
  humanoid
    .getNormalizedBoneNode('rightUpperArm')
    ?.rotation.set(pose.rightUpperArmX, pose.rightUpperArmY, pose.rightUpperArm)
  humanoid
    .getNormalizedBoneNode('leftLowerArm')
    ?.rotation.set(pose.leftLowerArmX, pose.leftLowerArmY, pose.leftLowerArm)
  humanoid
    .getNormalizedBoneNode('rightLowerArm')
    ?.rotation.set(pose.rightLowerArmX, pose.rightLowerArmY, pose.rightLowerArm)
  humanoid.getNormalizedBoneNode('leftHand')?.rotation.set(pose.leftHandX, pose.leftHandY, pose.leftHandZ)
  humanoid.getNormalizedBoneNode('rightHand')?.rotation.set(pose.rightHandX, pose.rightHandY, pose.rightHandZ)
  applyHandPose(vrm, 'left', pose.leftGrip, pose.leftPeace, pose.heart, 0)
  applyHandPose(vrm, 'right', pose.rightGrip, pose.rightPeace, pose.heart, pose.rightThumb)
}

const FINGER_WEIGHT: Record<string, number> = { Index: 0.84, Middle: 0.96, Ring: 1.1, Little: 1.24 }
/** A living open hand never lies flat: grip 0 still curls the fingers this much. */
const RELAXED_CURL = 0.15

function applyHandPose(
  vrm: VRM,
  side: 'left' | 'right',
  grip: number,
  peace: number,
  heart: number,
  thumbUp: number,
): void {
  const sign = side === 'left' ? -1 : 1
  // Everything blends by `peace`: a switch at peace > 0 snapped the thumb and the fist cascade in one frame.
  const p = Math.min(1, Math.max(0, peace))
  for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
    const extended = finger === 'Index' || finger === 'Middle'
    const cascade = FINGER_WEIGHT[finger] + (1 - FINGER_WEIGHT[finger]) * p
    const curl = (RELAXED_CURL + grip * (1 - RELAXED_CURL)) * cascade * (extended ? 1 - p : 1)
    const spread = extended ? p * (finger === 'Index' ? 0.12 : -0.12) : 0
    applyFingerPose(vrm, `${side}${finger}`, sign * curl, spread)
  }
  const mix = (from: number, to: number) => from * (1 - p) + to * p
  // Thumbs-up: the thumb stays straight out of the fist instead of folding over it.
  const proximalY = sign * grip * 0.8 * (1 - thumbUp)
  vrm.humanoid
    .getNormalizedBoneNode(`${side}ThumbProximal`)
    ?.rotation.set(0, mix(proximalY, -sign * 0.3), mix(0, sign * 0.55))
  // The hilt grip curls the distal joint too; outside the peace sign it rests straight.
  vrm.humanoid.getNormalizedBoneNode(`${side}ThumbDistal`)?.rotation.set(0, 0, mix(0, sign * 0.45))
  const baseZ = -sign * (heart * 1.1 + grip * 0.25 * (1 - thumbUp))
  vrm.humanoid
    .getNormalizedBoneNode(`${side}ThumbMetacarpal`)
    ?.rotation.set(0, mix(sign * thumbUp * 0.35, -sign * 0.35), mix(baseZ, sign * 0.5))
}

function applyFingerPose(vrm: VRM, finger: string, curl: number, spread: number): void {
  for (const joint of ['Proximal', 'Intermediate', 'Distal'] as const) {
    const node = vrm.humanoid.getNormalizedBoneNode(`${finger}${joint}` as VRMHumanBoneName)
    if (!node) continue
    const flexion = joint === 'Proximal' ? 1.1 : joint === 'Intermediate' ? 1.5 : 0.9
    node.rotation.set(0, joint === 'Proximal' ? spread : 0, curl * flexion)
  }
}

/**
 * Adds what the gesture asks of torso, shoulders and head beyond `from`. Called with the resting pose
 * under the captured clip and with the difference on top of it: the clip keeps breathing under a gesture.
 */
export function addBodyPoseOffsets(humanoid: Humanoid, to: Readonly<ArmPose>, from?: Readonly<ArmPose>): void {
  const by = (key: keyof ArmPose) => to[key] - (from?.[key] ?? 0)
  const chest = humanoid.getNormalizedBoneNode('chest')
  const spine = humanoid.getNormalizedBoneNode('spine')
  const head = humanoid.getNormalizedBoneNode('head')
  // A back bends along its length: one joint taking the whole bow is a hinge.
  if (chest) {
    chest.rotation.x += by('chestX') * 0.6
    chest.rotation.y += by('spineY') * 0.55
  }
  if (spine) {
    spine.rotation.x += by('chestX') * 0.4
    spine.rotation.y += by('spineY') * 0.45
    spine.rotation.z += by('spineZ')
  }
  if (head) {
    head.rotation.x += by('headX')
    // The face stays with the viewer while the chest turns under it.
    head.rotation.y += by('headY') - by('spineY') * 0.6
    head.rotation.z += by('headZ')
  }
  const leftShoulder = humanoid.getNormalizedBoneNode('leftShoulder')
  const rightShoulder = humanoid.getNormalizedBoneNode('rightShoulder')
  if (leftShoulder) leftShoulder.rotation.z += by('leftShoulder')
  if (rightShoulder) rightShoulder.rotation.z -= by('rightShoulder')
  // Added, not set: a crouch bends the captured stance instead of snapping her to attention.
  for (const [bone, key] of LEG_CHANNELS) {
    const node = humanoid.getNormalizedBoneNode(bone)
    if (node) node.rotation.x += by(key)
  }
}

const LEG_CHANNELS = [
  ['leftUpperLeg', 'leftUpperLegX'],
  ['rightUpperLeg', 'rightUpperLegX'],
  ['leftLowerLeg', 'leftLowerLegX'],
  ['rightLowerLeg', 'rightLowerLegX'],
] as const

/** How low the hips go (m) when she sits; a dance crouch stays well above it. */
export const SEAT_DROP = 0.42
/** How far back (m) the hips travel onto the seat: the feet stay put and the shins end upright. */
export const SEAT_BACK = 0.3
/** Trunk lean (rad) halfway down or up: the weight goes over the feet before it leaves or meets the seat. */
const SEAT_LEAN = 0.42
/** Thighs lean in this much (rad) so the knees touch: a standing stance keeps them apart. */
const KNEES_TOGETHER = 0.09
const seatEuler = new THREE.Euler()
const seatTurn = new THREE.Quaternion()

/** 0 standing … 1 on the seat, read from the pose itself. */
export function seatedShare(pose: Readonly<ArmPose>): number {
  return Math.min(1, Math.max(0, -pose.hipsY / SEAT_DROP))
}

/** How far behind her standing place the hips are for this pose; a dance crouch stays over the feet. */
export function sitBack(pose: Readonly<ArmPose>): number {
  const past = Math.max(0, (seatedShare(pose) - 0.25) / 0.75)
  return (SEAT_BACK * past * past * 1.15) / (past + 0.15)
}

/** Nobody drops straight down onto a chair: the trunk bows on the way and comes back up on arrival. */
export function leanIntoSeat(humanoid: Humanoid, pose: Readonly<ArmPose>): void {
  const past = Math.max(0, (seatedShare(pose) - 0.25) / 0.75)
  const lean = SEAT_LEAN * bell(past)
  if (lean <= 0) return
  const bow = (bone: VRMHumanBoneName, share: number) => {
    const node = humanoid.getNormalizedBoneNode(bone)
    if (node) node.rotation.x += lean * share
  }
  bow('spine', 0.6)
  bow('chest', 0.4)
  bow('neck', -0.3)
  bow('head', -0.3)
}

/** Sitting replaces the captured stance with closed knees; left open, the lap shows under the skirt. */
export function closeKnees(humanoid: Humanoid, pose: Readonly<ArmPose>): void {
  const seat = easePose((seatedShare(pose) - 0.3) / 0.6)
  if (seat <= 0) return
  const settle = (bone: VRMHumanBoneName, x: number, z: number) =>
    humanoid.getNormalizedBoneNode(bone)?.quaternion.slerp(seatTurn.setFromEuler(seatEuler.set(x, 0, z)), seat)
  settle('hips', 0, 0)
  settle('leftUpperLeg', pose.leftUpperLegX, -KNEES_TOGETHER)
  settle('rightUpperLeg', pose.rightUpperLegX, KNEES_TOGETHER)
  settle('leftLowerLeg', pose.leftLowerLegX, KNEES_TOGETHER / 2)
  settle('rightLowerLeg', pose.rightLowerLegX, -KNEES_TOGETHER / 2)
  settle('leftFoot', 0, 0)
  settle('rightFoot', 0, 0)
}

export function readArmPose(humanoid: Humanoid | undefined, bodyPose: ArmPose): ArmPose {
  if (!humanoid) return { ...ARM_REST }
  const read = (bone: 'leftUpperArm' | 'rightUpperArm' | 'leftLowerArm' | 'rightLowerArm') =>
    humanoid.getNormalizedBoneNode(bone)?.rotation.z ?? ARM_REST[bone]
  return {
    ...bodyPose,
    leftUpperArm: read('leftUpperArm'),
    rightUpperArm: read('rightUpperArm'),
    leftLowerArm: read('leftLowerArm'),
    rightLowerArm: read('rightLowerArm'),
    leftLowerArmY: humanoid.getNormalizedBoneNode('leftLowerArm')?.rotation.y ?? 0,
    rightLowerArmY: humanoid.getNormalizedBoneNode('rightLowerArm')?.rotation.y ?? 0,
    leftUpperArmX: humanoid.getNormalizedBoneNode('leftUpperArm')?.rotation.x ?? 0,
    leftUpperArmY: humanoid.getNormalizedBoneNode('leftUpperArm')?.rotation.y ?? 0,
    rightUpperArmX: humanoid.getNormalizedBoneNode('rightUpperArm')?.rotation.x ?? 0,
    rightUpperArmY: humanoid.getNormalizedBoneNode('rightUpperArm')?.rotation.y ?? 0,
    leftLowerArmX: humanoid.getNormalizedBoneNode('leftLowerArm')?.rotation.x ?? 0,
    rightLowerArmX: humanoid.getNormalizedBoneNode('rightLowerArm')?.rotation.x ?? 0,
    leftHandY: humanoid.getNormalizedBoneNode('leftHand')?.rotation.y ?? 0,
    rightHandY: humanoid.getNormalizedBoneNode('rightHand')?.rotation.y ?? 0,
  }
}

/** The resting stance under everything, written whole: later layers add to it and must find it clean. */
export function writeStance(humanoid: Humanoid, weight: number): void {
  for (const bone of ['neck', 'head', 'chest', 'spine', 'leftShoulder', 'rightShoulder'] as const) {
    humanoid.getNormalizedBoneNode(bone)?.rotation.set(0, 0, 0)
  }
  // Contrapposto: weight on one leg tilts the pelvis, the legs undo it so the feet stay planted.
  const hips = humanoid.getNormalizedBoneNode('hips')
  if (hips) {
    hips.rotation.z = CONTRAPPOSTO_HIP - weight * 0.012
    // Absolute base for the ambient twist added later in the frame, or it accumulates every frame.
    hips.rotation.y = 0
  }

  const leftUpperLeg = humanoid.getNormalizedBoneNode('leftUpperLeg')
  const rightUpperLeg = humanoid.getNormalizedBoneNode('rightUpperLeg')
  // Anime stance: legs drawn together, thighs and toes turned slightly in (uchimata), the free
  // right knee leaning toward the standing leg. Parallel, apart feet read as standing at attention.
  if (leftUpperLeg) {
    leftUpperLeg.rotation.x = 0
    leftUpperLeg.rotation.z = weight * 0.01 - CONTRAPPOSTO_HIP - LEG_ADDUCT
    leftUpperLeg.rotation.y = -TOE_IN
  }
  if (rightUpperLeg) {
    rightUpperLeg.rotation.x = 0
    rightUpperLeg.rotation.z = weight * 0.01 - CONTRAPPOSTO_HIP + LEG_ADDUCT * 1.6
    rightUpperLeg.rotation.y = TOE_IN * 1.4
  }
  // Knees meet while the feet stay a little apart: the soft "A" of an anime girl standing.
  const leftLowerLeg = humanoid.getNormalizedBoneNode('leftLowerLeg')
  const rightLowerLeg = humanoid.getNormalizedBoneNode('rightLowerLeg')
  leftLowerLeg?.rotation.set(0, 0, KNEE_IN)
  rightLowerLeg?.rotation.set(0, 0, -KNEE_IN * 1.3)
}

const CONTRAPPOSTO_HIP = 0.05
const LEG_ADDUCT = 0.05
const KNEE_IN = 0.06
const TOE_IN = 0.1

export function applyGaze(
  vrm: VRM,
  gaze: GazeDriver,
  glance: GlanceDriver,
  lookTarget: THREE.Object3D,
  eyeTarget: THREE.Object3D,
  headOrigin: THREE.Vector3,
  busy: boolean,
  dt: number,
  walk: VrmWalk,
): void {
  const head = vrm.humanoid.getNormalizedBoneNode('head')
  const neck = vrm.humanoid.getNormalizedBoneNode('neck')
  if (head) head.getWorldPosition(headOrigin)
  const target = seenFrom(walk, lookTarget.position, headOrigin)
  gaze.advance(dt, busy ? { yaw: 0, pitch: 0 } : headAnglesToward(target, headOrigin))
  glance.advance(dt)
  const { yaw, pitch } = gaze.head
  if (neck) {
    neck.rotation.x += pitch * NECK_SHARE
    neck.rotation.y += yaw * NECK_SHARE
  }
  if (head) {
    head.rotation.x += pitch * (1 - NECK_SHARE)
    head.rotation.y += yaw * (1 - NECK_SHARE)
  }
  eyeTarget.position.set(target.x + gaze.saccade.x + glance.x, target.y + gaze.saccade.y + glance.y, target.z)
  if (walk.turned) eyeTarget.position.sub(headOrigin).applyAxisAngle(UP, walk.turned).add(headOrigin)
}

const UP = new THREE.Vector3(0, 1, 0)
const seen = new THREE.Vector3()
const ahead = new THREE.Vector3()
/** The viewer as she sees them from her own front; behind her back they give way to what is ahead. */
function seenFrom(walk: VrmWalk, target: THREE.Vector3, eyes: THREE.Vector3): THREE.Vector3 {
  if (!walk.turned) return target
  seen.copy(target).sub(eyes).applyAxisAngle(UP, -walk.turned)
  return seen.lerp(ahead.set(0, target.y - eyes.y, 2), 1 - walk.facing).add(eyes)
}

/** Nod and headshake, written whole on a scratch node the caller adds to the head. */
export function animateVrmHead(
  head: THREE.Object3D,
  nodImpulse: number,
  actionRemaining: number,
  actionDuration: number,
  actionName: string,
): void {
  const envelope = actionRemaining > 0 ? Math.sin((actionRemaining / actionDuration) * Math.PI) ** 2 : 0
  head.rotation.x = Math.sin(nodImpulse * Math.PI * 2) * 0.25 * nodImpulse
  head.rotation.y = actionName === 'shakehead' ? Math.sin(actionRemaining * 14) * 0.22 * envelope : 0
}
