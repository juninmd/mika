/**
 * Keeps the hands on the outside of the clothes. A gesture is one set of angles for every skin; hanging
 * beside a wide skirt the same arm sank up to 15 cm into it, and on a bare lap it hovered 5 cm above.
 */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type SpringState, springTo } from './damped-spring'
import { ClothesFit } from './vrm-clothes-fit'
import type { VrmDeskWork } from './vrm-desk-work'
import { easePose } from './vrm-keyframes'
import type { LapHeight } from './vrm-look'
import { aim, bendTwoBone } from './vrm-two-bone'

/** Half the thickness of a hand or finger (m): the bones run through its middle. */
const HAND_HALF = 0.014
/** Fingertips stay this far (m) behind the knee joint: past it they hang in the air. */
const KNEE_EDGE = 0.02
/** How much lower the elbow aims for each metre the hand is moved on the lap. */
const ELBOW_DROP = 3
/** An arm deep inside the measured cloth is a pose the map cannot explain: never push further than this. */
const MAX_PUSH = 0.2
/** Response of the correction (1/s): quick enough for a wave, soft enough to hide the map's cells. */
const PUSH_OMEGA = 36
/** Time (s) the spring trails a moving target, and the most the aim may run ahead (m) to make up for it. */
const PUSH_LAG = 2 / PUSH_OMEGA
const MAX_LEAD = 0.1
const HAND_POINTS = [
  'Hand',
  'IndexProximal',
  'MiddleProximal',
  'LittleProximal',
  'IndexDistal',
  'MiddleDistal',
  'LittleDistal',
  'ThumbDistal',
] as const

interface Arm {
  upper: THREE.Object3D
  lower: THREE.Object3D
  hand: THREE.Object3D
  points: THREE.Object3D[]
  thigh: THREE.Object3D
  shin: THREE.Object3D
  /** Out of the clothes, along the hips' X and Z. */
  out: readonly [SpringState, SpringState]
  /** The push the previous frame asked for. */
  asked: THREE.Vector3
  /** Onto the lap: up and forward in the world. */
  lap: readonly [SpringState, SpringState]
}

const at = new THREE.Vector3()
/** What this frame asks of the arm: out of the clothes (hips' frame) and onto the lap (world). */
const clear = new THREE.Vector3()
const settle = new THREE.Vector3()
const lead = new THREE.Vector3()
const handAt = new THREE.Vector3()
const hipAt = new THREE.Vector3()
const kneeAt = new THREE.Vector3()
const shoulderAt = new THREE.Vector3()
const pole = new THREE.Vector3()
const turn = new THREE.Quaternion()

function findArm(vrm: VRM, side: 'left' | 'right'): Arm | null {
  const bone = (name: 'UpperArm' | 'LowerArm' | 'UpperLeg' | 'LowerLeg' | (typeof HAND_POINTS)[number]) =>
    vrm.humanoid.getNormalizedBoneNode(`${side}${name}`)
  const [upper, lower, hand, thigh, shin] = [
    bone('UpperArm'),
    bone('LowerArm'),
    bone('Hand'),
    bone('UpperLeg'),
    bone('LowerLeg'),
  ]
  if (!upper || !lower || !hand || !thigh || !shin || lower.parent !== upper || hand.parent !== lower) return null
  const still = (): SpringState => ({ value: 0, velocity: 0 })
  return {
    upper,
    lower,
    hand,
    points: HAND_POINTS.map(bone).filter((node) => node !== null),
    thigh,
    shin,
    out: [still(), still()],
    asked: new THREE.Vector3(),
    lap: [still(), still()],
  }
}

export class HandRest {
  private readonly fit = new ClothesFit()
  private readonly hipsAtRest = new THREE.Vector3()
  private hips: THREE.Object3D | null = null
  private arms: Arm[] = []
  private lap: LapHeight = [0, 0]

  /** Call once per model, before any pose moves its hips. */
  attach(vrm: VRM): void {
    this.hips = vrm.humanoid.getNormalizedBoneNode('hips')
    this.arms = (['left', 'right'] as const).map((side) => findArm(vrm, side)).filter((arm) => arm !== null)
    if (!this.hips) return
    vrm.scene.updateWorldMatrix(true, true)
    vrm.scene.worldToLocal(this.hips.getWorldPosition(this.hipsAtRest))
  }

  /** Call whenever the visible clothes change. */
  wear(vrm: VRM, lap: LapHeight): void {
    this.lap = lap
    if (this.hips && this.arms.length > 0) this.fit.measure(vrm, this.hipsAtRest)
  }

  /** Last word on the arms: call with the whole pose written. `seated` is 0 standing … 1 on a seat. */
  apply(root: THREE.Object3D, seated: number, dt: number, desk?: VrmDeskWork): void {
    if (!this.hips || this.arms.length === 0) return
    root.updateWorldMatrix(true, true)
    const typing = desk?.typing ?? 0
    const onLap = easePose((seated - 0.75) / 0.25) * (1 - typing)
    for (const arm of this.arms) {
      clear.set(0, 0, 0)
      settle.set(0, 0, 0)
      // On the way down the skirt folds and the standing map no longer describes it.
      this.outOfClothes(arm, 1 - easePose((seated - 0.2) / 0.3))
      this.ontoLap(arm, onLap)
      this.move(arm, dt)
      if (typing > 0) desk?.reachKeys(arm)
    }
  }

  /** Straight out from the hips, by as much as the deepest part of the hand is inside. */
  private outOfClothes(arm: Arm, weight: number): void {
    if (weight <= 0 || !this.hips) return
    let deepest = 0
    for (const node of arm.points) {
      this.hips.worldToLocal(at.setFromMatrixPosition(node.matrixWorld))
      const radius = this.fit.radiusToward(at.x, at.y, at.z)
      if (radius > 0) deepest = Math.max(deepest, radius + HAND_HALF - Math.hypot(at.x, at.z))
    }
    if (deepest <= 0) return
    this.hips.worldToLocal(at.setFromMatrixPosition(arm.hand.matrixWorld)).setY(0).normalize()
    clear.addScaledVector(at, Math.min(MAX_PUSH, deepest) * weight)
  }

  /** Back from the knee's edge, then down (or up) until the hand touches what covers the thigh. */
  private ontoLap(arm: Arm, weight: number): void {
    if (weight <= 0 || !this.hips) return
    hipAt.setFromMatrixPosition(arm.thigh.matrixWorld)
    kneeAt.setFromMatrixPosition(arm.shin.matrixWorld)
    let gap = Number.POSITIVE_INFINITY
    let past = 0
    for (const node of arm.points) {
      at.setFromMatrixPosition(node.matrixWorld)
      const along = Math.min(1, Math.max(0, (at.z - hipAt.z) / (kneeAt.z - hipAt.z || 1)))
      past = Math.max(past, at.z + KNEE_EDGE - kneeAt.z)
      const cloth = this.lap[0] + (this.lap[1] - this.lap[0]) * Math.max(0, along * 2 - 1)
      gap = Math.min(gap, at.y - HAND_HALF - cloth - (hipAt.y + (kneeAt.y - hipAt.y) * along))
    }
    settle.y -= Math.max(-MAX_PUSH, Math.min(MAX_PUSH, gap)) * weight
    settle.z -= past * weight
  }

  /** A hand that swings down into the skirt meets it already moving out: a spring alone gets there late. */
  private runAhead(arm: Arm, dt: number): void {
    const growing = clear.length() - arm.asked.length()
    lead.subVectors(clear, arm.asked).multiplyScalar(PUSH_LAG / Math.max(dt, 1e-3))
    arm.asked.copy(clear)
    if (growing > 0) clear.add(lead.clampLength(0, MAX_LEAD))
  }

  private move(arm: Arm, dt: number): void {
    if (!this.hips) return
    this.runAhead(arm, dt)
    at.set(springTo(arm.out[0], clear.x, PUSH_OMEGA, dt), 0, springTo(arm.out[1], clear.z, PUSH_OMEGA, dt))
    if (at.lengthSq() > 1e-8) this.swingOut(arm, at.applyQuaternion(this.hips.getWorldQuaternion(turn)))
    at.set(0, springTo(arm.lap[0], settle.y, PUSH_OMEGA, dt), springTo(arm.lap[1], settle.z, PUSH_OMEGA, dt))
    const moved = at.length()
    if (moved < 1e-4) return
    at.add(handAt.setFromMatrixPosition(arm.hand.matrixWorld))
    // A hand drawn back folds the arm, and the spare length must drop beside her, not flare out.
    pole.setFromMatrixPosition(arm.lower.matrixWorld)
    pole.y -= moved * ELBOW_DROP
    bendTwoBone(arm.upper, arm.lower, arm.hand, at, pole, arm.hand.getWorldQuaternion(turn))
  }

  /** From the shoulder, elbow as it is: bending a hanging arm that is almost straight makes the elbow snap. */
  private swingOut(arm: Arm, by: THREE.Vector3): void {
    shoulderAt.setFromMatrixPosition(arm.upper.matrixWorld)
    handAt.setFromMatrixPosition(arm.hand.matrixWorld).sub(shoulderAt)
    aim(arm.upper, handAt, by.add(handAt))
  }
}
