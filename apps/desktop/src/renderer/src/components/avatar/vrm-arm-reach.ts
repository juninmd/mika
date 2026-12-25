/** Puts her right hand at a point in front of her, whatever the length of the arm each skin has. */
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { bendTwoBone } from './vrm-two-bone'

/** Her own frame: +X to her left, +Y up, +Z forward. */
export interface HandPose {
  /** Where the tool goes, from the shoulder, in arm lengths. */
  at: THREE.Vector3
  turn: THREE.Quaternion
}

/** `right` hands rest with the fingers along -X, the palm down and the thumb toward +Z. */
export function rightHandTurn(fingers: THREE.Vector3, palm: THREE.Vector3): THREE.Quaternion {
  const x = fingers.clone().normalize().negate()
  const y = palm.clone().negate()
  y.addScaledVector(x, -x.dot(y)).normalize()
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)),
  )
}

interface Arm {
  root: THREE.Object3D
  upper: THREE.Object3D
  lower: THREE.Object3D
  hand: THREE.Object3D
  length: number
}

const target = new THREE.Vector3()
const shift = new THREE.Vector3()
const pole = new THREE.Vector3()
const facing = new THREE.Quaternion()
const wristTurn = new THREE.Quaternion()
const roll = new THREE.Quaternion()
const before = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()] as const
/** The elbow hangs below the shoulder and a little away from the body. */
const ELBOW = new THREE.Vector3(-0.45, -1, -0.15)

/** Moves half of the wrist's roll into the forearm, as a real one does, or the sleeve wrings like a cloth. */
function shareRoll(lower: THREE.Object3D, hand: THREE.Object3D): void {
  const { x, w } = hand.quaternion
  const angle = Math.atan2(Math.sin(Math.atan2(x, w) * 2), Math.cos(Math.atan2(x, w) * 2))
  roll.set(Math.sin(angle / 4), 0, 0, Math.cos(angle / 4))
  lower.quaternion.multiply(roll)
  hand.quaternion.premultiply(roll.invert())
}

export class ArmReach {
  private constructor(
    private readonly vrm: VRM,
    private readonly arm: Arm,
    /** Wrist to the base of the fingers (m): what a grip is measured in. */
    readonly palm: number,
  ) {}

  static from(vrm: VRM): ArmReach | null {
    const bone = (name: VRMHumanBoneName) => vrm.humanoid?.getNormalizedBoneNode(name)
    const [upper, lower, hand, finger] = [
      bone('rightUpperArm'),
      bone('rightLowerArm'),
      bone('rightHand'),
      bone('rightMiddleProximal'),
    ]
    if (!upper || !lower || !hand || !finger) return null
    const length = lower.position.length() + hand.position.length()
    return new ArmReach(vrm, { root: vrm.scene, upper, lower, hand, length }, finger.position.length())
  }

  get length(): number {
    return this.arm.length
  }

  /** World point of a place given like `HandPose.at`. */
  pointInto(out: THREE.Vector3, at: THREE.Vector3): THREE.Vector3 {
    const { root, upper, length } = this.arm
    root.getWorldQuaternion(facing)
    return out.copy(at).multiplyScalar(length).applyQuaternion(facing).add(upper.getWorldPosition(pole))
  }

  /** World turn of something given in her own frame. */
  turnInto(out: THREE.Quaternion, turn: THREE.Quaternion): THREE.Quaternion {
    return this.arm.root.getWorldQuaternion(out).multiply(turn)
  }

  /** World place of a point of the hand; `offset` is in hand space, in palms. */
  gripInto(out: THREE.Vector3, turnOut: THREE.Quaternion, offset: THREE.Vector3): void {
    this.arm.hand.updateWorldMatrix(true, false)
    this.arm.hand.getWorldQuaternion(turnOut)
    out.copy(offset).multiplyScalar(this.palm).applyQuaternion(turnOut).add(this.arm.hand.getWorldPosition(target))
  }

  /**
   * Eases the arm from the pose the body wrote (`weight` 0) to the reach (1), with `lead` (metres, hand
   * space) landing on the pose's place. Call before `vrm.update()`.
   */
  blend(
    pose: HandPose,
    lead: THREE.Vector3,
    fingers: ReadonlyMap<VRMHumanBoneName, THREE.Quaternion>,
    weight: number,
  ): void {
    const { root, upper, lower, hand } = this.arm
    const bones = [upper, lower, hand]
    bones.forEach((bone, i) => {
      before[i].copy(bone.quaternion)
    })
    root.updateWorldMatrix(true, true)
    this.pointInto(target, pose.at)
    this.turnInto(wristTurn, pose.turn)
    target.sub(shift.copy(lead).applyQuaternion(wristTurn))
    pole.copy(ELBOW).applyQuaternion(facing).add(upper.getWorldPosition(shift))
    bendTwoBone(upper, lower, hand, target, pole, wristTurn)
    shareRoll(lower, hand)
    bones.forEach((bone, i) => {
      bone.quaternion.copy(before[i].slerp(bone.quaternion, weight))
    })
    for (const [name, turn] of fingers) this.vrm.humanoid.getNormalizedBoneNode(name)?.quaternion.slerp(turn, weight)
  }
}
