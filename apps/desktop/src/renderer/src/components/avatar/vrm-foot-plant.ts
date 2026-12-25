/**
 * Keeps the feet on the floor. The pelvis sways, turns and drops over them and the knees follow by
 * two-bone IK; when a pose wants a foot somewhere else, she takes a step there instead of sliding.
 */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type SpringState, springTo } from './damped-spring'
import { easePose } from './vrm-keyframes'
import { bendTwoBone } from './vrm-two-bone'

/** The pose may move a planted foot this far (m) before she steps. */
const STEP_AT = 0.035
/** Or turn it this much (rad). */
const TURN_AT = 0.3
const STEP_SEC = 0.36
/** Above its resting height by this much, the foot is in the air on purpose: follow it. */
const AIRBORNE = 0.035
/** A leg pulled fully straight snaps at the knee: stop just short. */
const MAX_REACH = 0.9995
/**
 * From here on (share of the leg's length) the leg straightens ever more slowly. Near full stretch a
 * millimetre at the foot moves the knee by centimetres, so a hard stop made it pop on every step.
 */
const SOFT_REACH = 0.992
/** The most the pelvis sinks (m) so that a foot out of reach stays on the floor. */
const MAX_SINK = 0.06
/** Response of that sink (1/s): a foot leaving the floor frees the hips, and they must not spring up. */
const SINK_OMEGA = 12

interface Leg {
  upper: THREE.Object3D
  lower: THREE.Object3D
  foot: THREE.Object3D
  restY: number
  /** Which way her toes point along Z: VRM 0 bodies face the other way. */
  forward: number
  /** Where the foot stands, in the frame of the model root at rest. */
  at: THREE.Vector3
  turn: THREE.Quaternion
  from: THREE.Vector3
  fromTurn: THREE.Quaternion
  /** Where the pose puts it this frame. */
  want: THREE.Vector3
  wantTurn: THREE.Quaternion
  /** Seconds into the current step; negative while planted. */
  step: number
}

const hip = new THREE.Vector3()
const knee = new THREE.Vector3()
const pole = new THREE.Vector3()
const target = new THREE.Vector3()
const a = new THREE.Vector3()
const b = new THREE.Vector3()
const q = new THREE.Quaternion()
const worldQ = new THREE.Quaternion()
const base = new THREE.Matrix4()
const baseQ = new THREE.Quaternion()
const toRoot = new THREE.Matrix4()
const back = new THREE.Vector3()
const rootQ = new THREE.Quaternion()

function findLeg(vrm: VRM, side: 'left' | 'right'): Leg | null {
  const upper = vrm.humanoid.getNormalizedBoneNode(`${side}UpperLeg`)
  const lower = vrm.humanoid.getNormalizedBoneNode(`${side}LowerLeg`)
  const foot = vrm.humanoid.getNormalizedBoneNode(`${side}Foot`)
  if (!upper || !lower || !foot || lower.parent !== upper || foot.parent !== lower) return null
  if (lower.position.length() < 1e-3 || foot.position.length() < 1e-3) return null
  vrm.scene.updateWorldMatrix(true, true)
  const vector = () => new THREE.Vector3()
  const turn = () => new THREE.Quaternion()
  const restY = vrm.scene.worldToLocal(foot.getWorldPosition(vector())).y
  return {
    upper,
    lower,
    foot,
    restY,
    forward: (vrm.humanoid.getNormalizedBoneNode(`${side}Toes`)?.position.z ?? 1) < 0 ? -1 : 1,
    at: vector(),
    turn: turn(),
    from: vector(),
    fromTurn: turn(),
    want: vector(),
    wantTurn: turn(),
    step: -1,
  }
}

/** Where the root stands without this frame's sway, drop and sit-back. */
export interface RootRest {
  x: number
  y: number
  z: number
  turn: number
}

/** The length a leg takes when the pose asks for `span`: the same up to SOFT_REACH, then easing into MAX_REACH. */
export function softReach(span: number, length: number): number {
  const from = length * SOFT_REACH
  if (span <= from) return span
  const room = length * MAX_REACH - from
  return from + room * (1 - Math.exp(-(span - from) / room))
}

const legLength = (leg: Leg) => leg.lower.position.length() + leg.foot.position.length()

export class FootPlant {
  private legs: Leg[] = []
  private planted = false
  private readonly sunk: SpringState = { value: 0, velocity: 0 }

  attach(vrm: VRM): void {
    this.legs = (['left', 'right'] as const).map((side) => findLeg(vrm, side)).filter((leg) => leg !== null)
    this.planted = false
  }

  /**
   * Call with the whole frame's pose written. `lift` is how far a jump carries the feet. The root sinks
   * a little when a planted foot would otherwise be pulled off the floor.
   */
  apply(root: THREE.Object3D, rest: RootRest, lift: number, dt: number): void {
    if (this.legs.length < 2) return
    const drop = root.position.y - rest.y - lift
    root.updateWorldMatrix(true, true)
    toRoot.copy(root.matrixWorld).invert()
    root.getWorldQuaternion(rootQ).invert()
    // Sitting down moves the hips back over the chair: the feet stay where they were.
    back.set(0, 0, root.position.z - rest.z).applyQuaternion(rootQ)
    for (const leg of this.legs) {
      leg.want.setFromMatrixPosition(leg.foot.matrixWorld).applyMatrix4(toRoot)
      // Knees folded under dropped hips keep the foot on the floor: only what is left over is airborne.
      leg.want.y = Math.max(leg.want.y + drop, Math.min(leg.want.y, leg.restY))
      leg.want.x += back.x
      leg.want.z += back.z
      leg.foot.getWorldQuaternion(leg.wantTurn).premultiply(rootQ)
    }
    this.walk(dt)
    this.baseMatrix(root, rest, lift)
    root.position.y -= springTo(this.sunk, this.sink(), SINK_OMEGA, Number.isFinite(dt) ? Math.max(0, dt) : 0)
    root.updateWorldMatrix(false, true)
    for (const leg of this.legs) this.solve(leg)
  }

  private walk(dt: number): void {
    if (!this.planted) {
      for (const leg of this.legs) this.land(leg)
      this.planted = true
      return
    }
    const [first, second] = this.legs
    for (const leg of this.legs) if (leg.step >= 0) this.advance(leg, dt)
    if (first.step >= 0 || second.step >= 0) return
    const next = this.offset(first) >= this.offset(second) ? first : second
    if (this.offset(next) > 1) this.lift(next)
  }

  /** How badly the foot is out of place: past 1 it has to step. */
  private offset(leg: Leg): number {
    if (leg.want.y - leg.restY > AIRBORNE) return Number.POSITIVE_INFINITY
    const slide = Math.hypot(leg.want.x - leg.at.x, leg.want.z - leg.at.z)
    return Math.max(slide / STEP_AT, leg.turn.angleTo(leg.wantTurn) / TURN_AT)
  }

  private land(leg: Leg): void {
    leg.at.copy(leg.want)
    leg.turn.copy(leg.wantTurn)
    leg.step = -1
  }

  private lift(leg: Leg): void {
    leg.from.copy(leg.at)
    leg.fromTurn.copy(leg.turn)
    leg.step = 0
  }

  /** Swings toward wherever the pose wants the foot now, on a low arc that grows with the distance. */
  private advance(leg: Leg, dt: number): void {
    leg.step += Number.isFinite(dt) ? Math.max(0, dt) : 0
    const progress = Math.min(1, leg.step / STEP_SEC)
    const eased = easePose(progress)
    const distance = leg.from.distanceTo(leg.want)
    leg.at.lerpVectors(leg.from, leg.want, eased)
    leg.at.y += Math.sin(Math.PI * eased) * Math.min(0.045, 0.012 + distance * 0.2)
    leg.turn.slerpQuaternions(leg.fromTurn, leg.wantTurn, eased)
    // A foot the pose keeps in the air stays with it; it lands once the pose puts it down.
    if (progress >= 1 && leg.want.y - leg.restY <= AIRBORNE) this.land(leg)
  }

  /** How far the hips must come down for the leg that is stretched the most. */
  private sink(): number {
    let sink = 0
    for (const leg of this.legs) {
      hip.setFromMatrixPosition(leg.upper.matrixWorld).sub(target.copy(leg.at).applyMatrix4(base))
      const span = hip.length()
      const soft = softReach(span, legLength(leg))
      const across = Math.hypot(hip.x, hip.z)
      if (soft < span && soft > across) sink = Math.max(sink, hip.y - Math.sqrt(soft * soft - across * across))
    }
    return Math.min(sink, MAX_SINK)
  }

  private baseMatrix(root: THREE.Object3D, rest: RootRest, lift: number): void {
    baseQ.setFromAxisAngle(a.set(0, 1, 0), rest.turn)
    base.compose(b.set(rest.x, rest.y + lift, rest.z), baseQ, root.scale)
    if (!root.parent) return
    base.premultiply(root.parent.matrixWorld)
    baseQ.premultiply(root.parent.getWorldQuaternion(q))
  }

  private solve(leg: Leg): void {
    target.copy(leg.at).applyMatrix4(base)
    hip.setFromMatrixPosition(leg.upper.matrixWorld)
    knee.setFromMatrixPosition(leg.lower.matrixWorld)
    const span = target.distanceTo(hip)
    const reach = softReach(span, legLength(leg))
    if (span > reach)
      target
        .sub(hip)
        .multiplyScalar(reach / span)
        .add(hip)
    // The knee bends where the pose had it, and forward when the leg was straight.
    pole.copy(knee).add(a.set(0, 0, 0.3 * leg.forward).applyQuaternion(baseQ))
    bendTwoBone(leg.upper, leg.lower, leg.foot, target, pole, worldQ.copy(leg.turn).premultiply(baseQ))
  }
}
