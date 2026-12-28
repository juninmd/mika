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
/** Share of the step at each end that only lifts or lowers the foot: moved while still low, the toes scrape. */
const STEP_LIFT = 0.2
/** How high the foot goes (m), however short the step. */
const STEP_HEIGHT = [0.022, 0.05] as const
/** Above its resting height by this much, the foot is in the air on purpose: follow it. */
const AIRBORNE = 0.035
/** This close (m) to where it stands, the foot is down. */
const LANDED = 0.004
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
  fromGap: number
  fromTurn: THREE.Quaternion
  /** Where the pose puts it this frame. */
  want: THREE.Vector3
  wantTurn: THREE.Quaternion
  /** How far that is above the floor, heel or toes. */
  gap: number
  /** Where the current step comes down. It stops following the pose once the foot is lowering. */
  to: THREE.Vector3
  toTurn: THREE.Quaternion
  /** From the ankle to the toes, at rest. */
  toes: THREE.Vector3
  /** How fast (m/s) her walk leaves this foot behind, in the rest frame. */
  drift: THREE.Vector3
  /** Seconds into the current step; negative while planted. */
  step: number
}

const UP = new THREE.Vector3(0, 1, 0)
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
  const toes = vrm.humanoid.getNormalizedBoneNode(`${side}Toes`)?.position.clone() ?? vector().set(0, 0, 0.1)
  const restY = vrm.scene.worldToLocal(foot.getWorldPosition(vector())).y
  return {
    upper,
    lower,
    foot,
    restY,
    toes,
    gap: 0,
    to: vector(),
    toTurn: turn(),
    forward: toes.z < 0 ? -1 : 1,
    at: vector(),
    turn: turn(),
    from: vector(),
    fromGap: 0,
    fromTurn: turn(),
    want: vector(),
    wantTurn: turn(),
    drift: vector(),
    step: -1,
  }
}

/** Where the root stands without this frame's sway, drop and sit-back. */
export interface RootRest {
  x: number
  y: number
  z: number
  turn: number
  /** The part of `turn` done on the balls of both feet: they turn with her instead of stepping round. */
  spin?: number
}

/** The length a leg takes when the pose asks for `span`: the same up to SOFT_REACH, then easing into MAX_REACH. */
export function softReach(span: number, length: number): number {
  const from = length * SOFT_REACH
  if (span <= from) return span
  const room = length * MAX_REACH - from
  return from + room * (1 - Math.exp(-(span - from) / room))
}

const legLength = (leg: Leg) => leg.lower.position.length() + leg.foot.position.length()

/** Ankle height that puts the foot, turned this way, on the floor: on its heel or on its toes. */
function standing(leg: Leg, turn: THREE.Quaternion): number {
  return leg.restY + Math.max(0, leg.toes.y - a.copy(leg.toes).applyQuaternion(turn).y)
}

export class FootPlant {
  private legs: Leg[] = []
  private planted = false
  private readonly sunk: SpringState = { value: 0, velocity: 0 }
  private readonly last = { x: 0, z: 0, turn: 0, spin: 0 }
  /** Turning speed (rad/s) of the walk. */
  private turning = 0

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
      this.ground(leg)
    }
    this.carry(rest, dt)
    this.walk(dt)
    this.baseMatrix(root, rest, lift)
    root.position.y -= springTo(this.sunk, this.sink(), SINK_OMEGA, Number.isFinite(dt) ? Math.max(0, dt) : 0)
    root.updateWorldMatrix(false, true)
    for (const leg of this.legs) this.solve(leg)
  }

  /** A pose that leaves the foot just above or below the floor means it standing on it. */
  private ground(leg: Leg): void {
    leg.gap = leg.want.y - standing(leg, leg.wantTurn)
    if (leg.gap <= AIRBORNE) leg.want.y -= leg.gap
  }

  /** She walks and the floor does not: planted feet stay where they are while the rest frame moves over them. */
  private carry(rest: RootRest, dt: number): void {
    const { last } = this
    const [x, z, spin] = [last.x - rest.x, last.z - rest.z, rest.spin ?? 0]
    const stepped = rest.turn - spin - (last.turn - last.spin)
    Object.assign(last, { x: rest.x, z: rest.z, turn: rest.turn, spin })
    const still = !this.planted || !(dt > 0) || (x === 0 && z === 0 && stepped === 0)
    this.turning = still ? 0 : stepped / dt
    q.setFromAxisAngle(UP, -stepped)
    const moved = a.set(x, 0, z).applyAxisAngle(UP, -rest.turn)
    for (const leg of this.legs) {
      leg.drift.setScalar(0)
      if (still) continue
      leg.drift.copy(leg.want).sub(b.copy(leg.want).applyQuaternion(q).add(moved)).divideScalar(dt)
      for (const point of [leg.at, leg.from, leg.to]) point.applyQuaternion(q).add(moved)
      for (const facing of [leg.turn, leg.fromTurn, leg.toTurn]) facing.premultiply(q)
    }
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
    if (leg.gap > AIRBORNE) return Number.POSITIVE_INFINITY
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
    leg.fromGap = leg.at.y - standing(leg, leg.turn)
    leg.fromTurn.copy(leg.turn)
    leg.step = 0
  }

  /** Swings toward wherever the pose wants the foot now, on a low arc that grows with the distance. */
  private advance(leg: Leg, dt: number): void {
    leg.step += Number.isFinite(dt) ? Math.max(0, dt) : 0
    const progress = Math.min(1, leg.step / STEP_SEC)
    const airborne = leg.gap > AIRBORNE
    if (airborne || progress < 1 - STEP_LIFT) {
      // Walking, the foot comes down ahead of her, so that it is under her halfway through the next step.
      const lead = airborne ? 0 : (1.5 - progress) * STEP_SEC
      leg.to.copy(leg.want).addScaledVector(leg.drift, lead)
      leg.toTurn.copy(leg.wantTurn).premultiply(q.setFromAxisAngle(UP, this.turning * lead))
    }
    const eased = easePose((progress - STEP_LIFT) / (1 - 2 * STEP_LIFT))
    const height = Math.min(STEP_HEIGHT[1], STEP_HEIGHT[0] + leg.from.distanceTo(leg.to) * 0.2)
    leg.at.lerpVectors(leg.from, leg.to, eased)
    leg.turn.slerpQuaternions(leg.fromTurn, leg.toTurn, eased)
    const toGap = airborne ? leg.gap : 0
    const arc = Math.sin(Math.PI * progress) ** 2 * Math.max(0, height - leg.fromGap - toGap)
    leg.at.y = standing(leg, leg.turn) + leg.fromGap + (toGap - leg.fromGap) * eased + arc
    // A foot the pose keeps in the air stays with it; it comes down once the pose lowers it.
    if (progress < 1 || airborne) return
    if (leg.at.y - leg.want.y > LANDED) this.lift(leg)
    else leg.step = -1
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
