import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { ActivityObject } from '../../../lib/activity-object'
import { type SpringState, springTo } from '../damped-spring'
import { HeldProp } from '../props/held-prop'
import { PropRig } from '../props/prop-rig'
import type { PropClock } from '../props/prop-types'
import { ARM_REST, type ArmPose } from '../vrm-body-rig'
import { addBodyPoseOffsets, writeArmPose } from '../vrm-pose'
import { ACTIVITY_SPECS, type ActivitySpec } from './activity-specs'

/** Most tools answer in a blink: the object stays long enough to be seen for what it is. */
const SEEN_SEC = 2.6
/** With the next object already waiting, a shorter look will do. */
const SWAP_SEC = 1.2
const RAISE_OMEGA = 4.5
const YIELD_OMEGA = 7
const GONE = 0.005

const POSE_KEYS = Object.keys(ARM_REST) as (keyof ArmPose)[]
const ARM_PARTS = ['UpperArm', 'LowerArm', 'Hand']
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little']
const JOINTS = ['Metacarpal', 'Proximal', 'Intermediate', 'Distal']
const armBones = (side: 'left' | 'right'): VRMHumanBoneName[] =>
  [...ARM_PARTS, ...FINGERS.flatMap((finger) => JOINTS.map((joint) => `${finger}${joint}`))].map(
    (bone) => `${side}${bone}` as VRMHumanBoneName,
  )

/** The gesture fist keeps the thumb outside; around an object it closes over the fingers. */
function wrapThumb(vrm: VRM, side: 'left' | 'right', grip: number): void {
  const close = THREE.MathUtils.smoothstep(grip, 0.35, 0.6) * (side === 'left' ? 1 : -1)
  const bend = (joint: string, y: number, z: number) => {
    const node = vrm.humanoid.getNormalizedBoneNode(`${side}Thumb${joint}` as VRMHumanBoneName)
    node?.rotation.set(
      0,
      node.rotation.y * (1 - Math.abs(close)) + y * close,
      node.rotation.z * (1 - Math.abs(close)) + z * close,
    )
  }
  bend('Metacarpal', 0.45, -0.55)
  bend('Proximal', 0.45, -0.25)
  bend('Distal', 0.35, 0)
}

interface ArmBone {
  node: THREE.Object3D
  left: boolean
  /** Where the body left it this frame; then blended toward the hold. */
  before: THREE.Quaternion
}

interface Shown {
  id: ActivityObject
  spec: ActivitySpec
  held: HeldProp[]
  freeLeft: boolean
  seen: number
}

/**
 * The object that goes with what she is doing (`lib/activity-object.ts`). It lasts as long as the work, so it
 * is a layer over whatever the body does, not an action: emotes push it aside and it comes back after them.
 */
export class VrmActivityHand {
  private vrm?: VRM
  private rig: PropRig | null = null
  private bones: ArmBone[] = []
  private wanted: ActivityObject | null = null
  /** Asked for and not shown yet; survives the end of a tool that was too quick to be seen. */
  private queued: ActivityObject | null = null
  private shown: Shown | null = null
  private readonly raise: SpringState = { value: 0, velocity: 0 }
  private readonly pose: ArmPose = { ...ARM_REST }
  /** What the pose asks of head and chest, already blended. */
  private readonly lean: ArmPose = { ...ARM_REST }
  private readonly clock: PropClock = { progress: 0, time: 0 }
  private still = false

  constructor(private readonly scene: THREE.Scene) {}

  attach(vrm: VRM): void {
    this.vrm = vrm
    this.rig = vrm.humanoid ? PropRig.from(vrm) : null
    this.bones = (['left', 'right'] as const).flatMap((side) =>
      armBones(side).flatMap((bone) => {
        const node = vrm.humanoid?.getNormalizedBoneNode(bone)
        return node ? [{ node, left: side === 'left', before: new THREE.Quaternion() }] : []
      }),
    )
  }

  /** Reduced motion: she still holds the object, without the movement around it. */
  setReducedMotion(reduced: boolean): void {
    this.still = reduced
  }

  want(id: ActivityObject | null): void {
    if (id === this.wanted) return
    this.wanted = id
    if (id) this.queued = id === this.shown?.id ? null : id
  }

  /** Her hands are taken: idle poses wait. */
  get holding(): boolean {
    return this.shown !== null || this.queued !== null
  }

  /** Call after the body pose is written and before `vrm.update()`. `gesturing` is a move that needs the arms. */
  hold(dt: number, gesturing: boolean): void {
    if (gesturing && !this.wanted) this.giveUp()
    if (!this.shown && this.queued && !gesturing) this.take(this.queued)
    const now = this.shown
    if (!now) return
    const up = !gesturing && this.stays(now)
    const weight = springTo(this.raise, up ? 1 : 0, up ? RAISE_OMEGA : YIELD_OMEGA, dt)
    if (up && weight > 0.9) now.seen += dt
    if (!this.still) this.clock.time += dt
    if (!up && weight < GONE) {
      if (!gesturing) this.putAway()
      return
    }
    this.poseInto(this.pose, now.spec, this.clock.time)
    this.write(now, weight)
  }

  /** Call after `vrm.update()`, so the hands' world transforms are current. */
  update(): void {
    if (!this.shown || !this.rig) return
    for (const [i, prop] of this.shown.held.entries()) {
      // Between both hands it waits for them to meet, instead of floating in the gap.
      const from = this.shown.spec.held[i].anchor === 'mid' ? 0.8 : 0.5
      prop.place(this.rig, THREE.MathUtils.smoothstep(this.raise.value, from, 0.96), this.clock)
    }
  }

  private stays(now: Shown): boolean {
    if (this.queued) return now.seen < SWAP_SEC
    return now.id === this.wanted || now.seen < SEEN_SEC
  }

  /** The work ended while an emote had her arms: bringing the object back now would be old news. */
  private giveUp(): void {
    this.queued = null
    if (this.shown) this.shown.seen = SEEN_SEC
  }

  private take(id: ActivityObject): void {
    const spec = ACTIVITY_SPECS[id]
    const held = spec.held.map((prop) => new HeldProp(this.scene, prop))
    this.shown = { id, spec, held, freeLeft: spec.pose.leftUpperArm === undefined, seen: 0 }
    this.queued = null
    this.clock.time = 0
  }

  private putAway(): void {
    for (const prop of this.shown?.held ?? []) prop.dispose()
    this.shown = null
    this.raise.value = 0
    this.raise.velocity = 0
  }

  private poseInto(out: ArmPose, { pose, toward, loop }: ActivitySpec, time: number): void {
    const share = toward?.share(time) ?? 0
    for (const key of POSE_KEYS) {
      const from = pose[key] ?? ARM_REST[key]
      out[key] = from + ((toward?.pose[key] ?? from) - from) * share
    }
    loop?.(out, time)
  }

  private write(now: Shown, weight: number): void {
    const vrm = this.vrm
    if (!vrm?.humanoid) return
    for (const { node, before } of this.bones) before.copy(node.quaternion)
    writeArmPose(vrm, this.pose)
    wrapThumb(vrm, 'left', this.pose.leftGrip)
    wrapThumb(vrm, 'right', this.pose.rightGrip)
    for (const { node, left, before } of this.bones) {
      if (!left || !now.freeLeft) before.slerp(node.quaternion, weight)
      node.quaternion.copy(before)
    }
    for (const key of POSE_KEYS) this.lean[key] = ARM_REST[key] + (this.pose[key] - ARM_REST[key]) * weight
    addBodyPoseOffsets(vrm.humanoid, this.lean, ARM_REST)
  }

  dispose(): void {
    this.putAway()
    this.queued = null
  }
}
