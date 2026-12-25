/** Works at the coding desk: sits down, waits for the desk to slide in, then types with the hands on the keys. */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { POSES } from './vrm-body-poses'
import type { ArmPose } from './vrm-body-rig'
import { AT_LAPTOP } from './vrm-glance'
import { easePose } from './vrm-keyframes'
import type { LapHeight } from './vrm-look'
import { SEAT_BACK, SEAT_DROP } from './vrm-pose'
import { bendTwoBone } from './vrm-two-bone'

/** From standing to typing, and back up (s). One clock drives both ways, so the desk always leaves before she rises. */
const ARRIVE_SEC = 4.6
const LEAVE_SEC = 3
/**
 * Share of that clock where each part happens: the chair rolls in, she sits, lifts her hands, and only then
 * the desk slides in under them. Any other order pushes the hands through the board.
 */
const SIT = [0.2, 0.68] as const
const DESK = [0.74, 1] as const
const HANDS = [0.62, 0.8] as const
/** From the top of the lap to the desk's surface (m): the board itself plus room for the thighs. */
const OVER_LAP = 0.06
/** Keyboard centre, forward of the thigh joints (m). */
const KEYS_AHEAD = 0.36
/** Wrists over the desk (m): behind the keys, apart, and above the laptop's body. */
const WRIST = { x: 0.085, y: 0.058, z: -0.085 }
/** Hands turn in toward each other over the keys (rad), and the fingers slope down to them. */
const TOE_IN = 0.24
const SLOPE = 0.16
/** Key presses: how fast (rad/s), how deep (m), how far along the row the hands wander (m). */
const TAP_RATE = 19
const TAP_DEPTH = 0.007
const WANDER = 0.018
/** How quickly the typing starts and stops (1/s). */
const PACE_RATE = 8
/** The head follows more slowly (1/s): down to the screen (rad), and on one side while she waits (rad). */
const HEAD_RATE = 4
const HEAD_DOWN = 0.24
const HEAD_TILT = 0.17
/** Following the lines while she studies: how far the head turns to each side (rad) and how fast (rad/s). */
const SCAN = 0.09
const SCAN_RATE = 1.5
/** Below this pace she is between bursts: that is when she glances up at the owner. */
const GLANCE_UP = 0.15
/** How low the elbow hangs against the straight line (m). */
const ELBOW_DROP = 0.12

const POSE_KEYS = Object.keys(POSES.sitting) as (keyof ArmPose)[]
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const turn = new THREE.Quaternion()
const held = new THREE.Quaternion()
const euler = new THREE.Euler()
const phase = (ride: number, [from, to]: readonly [number, number]) => easePose((ride - from) / (to - from))

interface Typist {
  /** +1 on her left, which is world +X. */
  side: 1 | -1
  /** Way the hand faces in the T-pose. */
  rest: THREE.Quaternion
}

export interface ArmChain {
  upper: THREE.Object3D
  lower: THREE.Object3D
  hand: THREE.Object3D
}

export class VrmDeskWork {
  /** Whether she should be working; everything else follows from it over time. */
  wanted = false
  /** The agent is stuck until the owner answers: she stops typing and looks up. */
  waiting = false
  /** The agent is reading or thinking, not writing: her hands rest on the keys while she follows the lines. */
  studying = false
  /** Desk surface height and keyboard centre in the world, measured on the loaded model. */
  readonly keys = new THREE.Vector3(0, 0.56, 0.06)
  private readonly place = new THREE.Vector3()
  private readonly hands = new Map<THREE.Object3D, Typist>()
  private readonly blended = {} as ArmPose
  private thigh = 0.8
  private ride = 0
  private elapsed = 0
  /** 0 fingers still … 1 typing at full speed. */
  private pace = 0
  /** 0 at work … 1 waiting for the owner, head on one side. */
  private asking = 0
  /** 0 facing the owner … 1 bent over the screen. */
  private bent = 0
  /** 0 typing … 1 following the lines of what the agent reads. */
  private study = 0

  /** Call with the model in its rest pose. */
  attach(vrm: VRM): void {
    this.ride = 0
    this.hands.clear()
    vrm.scene.updateWorldMatrix(true, true)
    this.place.copy(vrm.scene.position)
    const thigh = vrm.humanoid.getNormalizedBoneNode('leftUpperLeg')
    if (thigh) this.thigh = target.setFromMatrixPosition(thigh.matrixWorld).y
    for (const [name, side] of [
      ['leftHand', 1],
      ['rightHand', -1],
    ] as const) {
      const hand = vrm.humanoid.getNormalizedBoneNode(name)
      if (hand) this.hands.set(hand, { side, rest: hand.getWorldQuaternion(new THREE.Quaternion()) })
    }
  }

  /** The desk clears whatever covers the lap: a full skirt needs a taller one. */
  wear(lap: LapHeight): void {
    const { x, z } = this.place
    this.keys.set(x, this.thigh - SEAT_DROP + Math.max(...lap) + OVER_LAP, z - SEAT_BACK + KEYS_AHEAD)
  }

  advance(dt: number, elapsed: number): void {
    this.elapsed = elapsed
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
    this.ride = Math.min(1, Math.max(0, this.ride + (this.wanted ? step / ARRIVE_SEC : -step / LEAVE_SEC)))
    // Bursts, with pauses to read; a request for the owner ends the burst within a moment, not in one frame.
    const burst = Math.sin(elapsed * 0.9) + Math.sin(elapsed * 0.37) * 0.6 + 0.9
    const goal = this.waiting || this.studying ? 0 : easePose(burst)
    this.pace += (goal - this.pace) * (1 - Math.exp(-step * PACE_RATE))
    this.bent += ((this.reading ? 1 : 0) - this.bent) * (1 - Math.exp(-step * HEAD_RATE))
    this.study += ((this.studying ? 1 : 0) - this.study) * (1 - Math.exp(-step * HEAD_RATE))
    this.asking += ((this.waiting ? 1 : 0) - this.asking) * (1 - Math.exp(-step * HEAD_RATE))
  }

  /** Anywhere between standing and typing: random gestures and the captured arms stay out. */
  get busy(): boolean {
    return this.ride > 0
  }

  /** 0 out of sight … 1 in front of her. */
  get deskIn(): number {
    return phase(this.ride, DESK)
  }

  /** 0 hands free … 1 on the keys. */
  get typing(): number {
    return phase(this.ride, HANDS)
  }

  /** The seated pose over `pose`; the hands find the keys afterwards, in `reachKeys`. */
  pose(pose: Readonly<ArmPose>): Readonly<ArmPose> {
    const seat = phase(this.ride, SIT)
    if (seat <= 0) return pose
    const out = Object.assign(this.blended, pose)
    const sitting: Partial<ArmPose> = POSES.sitting
    for (const key of POSE_KEYS) out[key] = pose[key] + ((sitting[key] ?? pose[key]) - pose[key]) * seat
    const press = this.typing * 0.1 * this.pace
    out.leftGrip += press * Math.sin(this.elapsed * TAP_RATE)
    out.rightGrip += press * Math.sin(this.elapsed * TAP_RATE * 0.87 + 1.8)
    out.headX += this.typing * this.bent * HEAD_DOWN
    out.headY += this.typing * this.study * SCAN * Math.sin(this.elapsed * SCAN_RATE)
    out.headZ += this.typing * this.asking * HEAD_TILT
    return out
  }

  /** What her eyes are on, or null when it is the owner. */
  get reading(): typeof AT_LAPTOP | null {
    return this.typing > 0.5 && (this.studying || this.pace > GLANCE_UP) ? AT_LAPTOP : null
  }

  /** Bends one arm so its wrist hovers over the keyboard. World matrices must be current. */
  reachKeys({ upper, lower, hand }: ArmChain): void {
    const typist = this.hands.get(hand)
    if (!typist) return
    const { side, rest } = typist
    const t = this.elapsed + (side < 0 ? 1.7 : 0)
    target.copy(this.keys)
    target.x += side * WRIST.x + Math.sin(t * 1.3) * WANDER * this.pace
    target.y += WRIST.y - Math.max(0, Math.sin(t * TAP_RATE * 0.5)) * TAP_DEPTH * this.pace
    target.z += WRIST.z
    pole.setFromMatrixPosition(hand.matrixWorld)
    target.lerpVectors(pole, target, this.typing)
    pole.setFromMatrixPosition(lower.matrixWorld)
    pole.y -= ELBOW_DROP * this.typing
    turn.setFromEuler(euler.set(SLOPE, side * -(Math.PI / 2 + TOE_IN), 0, 'YXZ')).multiply(rest)
    bendTwoBone(upper, lower, hand, target, pole, hand.getWorldQuaternion(held).slerp(turn, this.typing))
  }
}
