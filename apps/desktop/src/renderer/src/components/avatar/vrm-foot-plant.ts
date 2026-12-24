/**
 * Keeps the feet on the floor. The pelvis sways, turns and drops over them and the knees follow by
 * two-bone IK; when a pose wants a foot somewhere else, she takes a step there instead of sliding.
 */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { solveTwoBoneInto } from './vrm-grip'
import { easePose } from './vrm-keyframes'

/** The pose may move a planted foot this far (m) before she steps. */
const STEP_AT = 0.035
/** Or turn it this much (rad). */
const TURN_AT = 0.3
const STEP_SEC = 0.36
/** Above its resting height by this much, the foot is in the air on purpose: follow it. */
const AIRBORNE = 0.035
/** A leg pulled fully straight snaps at the knee: stop just short. */
const MAX_REACH = 0.999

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
const ankle = new THREE.Vector3()
const newKnee = new THREE.Vector3()
const newAnkle = new THREE.Vector3()
const pole = new THREE.Vector3()
const target = new THREE.Vector3()
const a = new THREE.Vector3()
const b = new THREE.Vector3()
const q = new THREE.Quaternion()
const parentQ = new THREE.Quaternion()
const worldQ = new THREE.Quaternion()
const base = new THREE.Matrix4()
const baseQ = new THREE.Quaternion()
const toRoot = new THREE.Matrix4()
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

/** Points `bone` from its current direction to a new one, in world space. */
function aim(bone: THREE.Object3D, current: THREE.Vector3, next: THREE.Vector3): void {
  q.setFromUnitVectors(current.normalize(), next.normalize())
  bone.getWorldQuaternion(worldQ).premultiply(q)
  setWorldQuaternion(bone, worldQ)
}

function setWorldQuaternion(bone: THREE.Object3D, world: THREE.Quaternion): void {
  bone.parent?.getWorldQuaternion(parentQ)
  bone.quaternion.copy(parentQ.invert().multiply(world))
  bone.updateWorldMatrix(false, true)
}

export class FootPlant {
  private legs: Leg[] = []
  private planted = false

  attach(vrm: VRM): void {
    this.legs = (['left', 'right'] as const).map((side) => findLeg(vrm, side)).filter((leg) => leg !== null)
    this.planted = false
  }

  /**
   * Call with the whole frame's pose written. `rest` is the root without this frame's sway, `lift` how
   * far a jump carries the feet.
   */
  apply(root: THREE.Object3D, rest: { x: number; y: number; turn: number }, lift: number, dt: number): void {
    if (this.legs.length < 2) return
    const drop = root.position.y - rest.y - lift
    root.updateWorldMatrix(true, true)
    toRoot.copy(root.matrixWorld).invert()
    root.getWorldQuaternion(rootQ).invert()
    for (const leg of this.legs) {
      leg.want.setFromMatrixPosition(leg.foot.matrixWorld).applyMatrix4(toRoot)
      // Knees folded under dropped hips keep the foot on the floor: only what is left over is airborne.
      leg.want.y = Math.max(leg.want.y + drop, Math.min(leg.want.y, leg.restY))
      leg.foot.getWorldQuaternion(leg.wantTurn).premultiply(rootQ)
    }
    this.walk(dt)
    this.baseMatrix(root, rest, lift)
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

  private baseMatrix(root: THREE.Object3D, rest: { x: number; y: number; turn: number }, lift: number): void {
    baseQ.setFromAxisAngle(a.set(0, 1, 0), rest.turn)
    base.compose(b.set(rest.x, rest.y + lift, root.position.z), baseQ, root.scale)
    if (!root.parent) return
    base.premultiply(root.parent.matrixWorld)
    baseQ.premultiply(root.parent.getWorldQuaternion(q))
  }

  private solve(leg: Leg): void {
    target.copy(leg.at).applyMatrix4(base)
    hip.setFromMatrixPosition(leg.upper.matrixWorld)
    knee.setFromMatrixPosition(leg.lower.matrixWorld)
    ankle.setFromMatrixPosition(leg.foot.matrixWorld)
    const reach = (hip.distanceTo(knee) + knee.distanceTo(ankle)) * MAX_REACH
    const span = target.distanceTo(hip)
    if (span > reach)
      target
        .sub(hip)
        .multiplyScalar(reach / span)
        .add(hip)
    // The knee bends where the pose had it, and forward when the leg was straight.
    pole.copy(knee).add(a.set(0, 0, 0.3 * leg.forward).applyQuaternion(baseQ))
    solveTwoBoneInto(newKnee, newAnkle, hip, knee, ankle, target, pole)
    aim(leg.upper, a.subVectors(knee, hip), b.subVectors(newKnee, hip))
    knee.setFromMatrixPosition(leg.lower.matrixWorld)
    ankle.setFromMatrixPosition(leg.foot.matrixWorld)
    aim(leg.lower, a.subVectors(ankle, knee), b.subVectors(newAnkle, newKnee))
    setWorldQuaternion(leg.foot, worldQ.copy(leg.turn).premultiply(baseQ))
  }
}
