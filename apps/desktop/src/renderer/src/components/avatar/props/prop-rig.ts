import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { Anchor, Hold, Vec } from './prop-types'

/** Lips in normalized head space. */
const LIPS = new THREE.Vector3(0, -0.008, 0.088)
/** Middle of a closed fist, in normalized hand space (x mirrors between hands). */
const FIST = new THREE.Vector3(0.062, -0.026, 0.006)
/** Just above the open palm. */
const PALM = new THREE.Vector3(0.07, -0.03, 0)
const UP = new THREE.Vector3(0, 1, 0)

// Normalized hands rest with the fingers along ±X, the palm down and the thumb toward +Z.
const HOLD_TURN: Record<'stick' | 'palm', THREE.Quaternion> = {
  stick: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  palm: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)),
}

const handAt = new THREE.Vector3()
const other = new THREE.Vector3()
const shift = new THREE.Vector3()

/** Where her hands, lips and feet are in the world this frame, for whatever she holds. */
export class PropRig {
  private readonly right: THREE.Object3D
  private readonly left: THREE.Object3D
  private readonly head: THREE.Object3D
  private readonly root: THREE.Object3D
  /** Where she stands when nothing takes her for a walk. */
  private readonly home: THREE.Vector3

  private constructor(right: THREE.Object3D, left: THREE.Object3D, head: THREE.Object3D, root: THREE.Object3D) {
    this.right = right
    this.left = left
    this.head = head
    this.root = root
    this.home = root.position.clone().setY(0)
  }

  static from(vrm: VRM): PropRig | null {
    const right = vrm.humanoid?.getNormalizedBoneNode('rightHand')
    const left = vrm.humanoid?.getNormalizedBoneNode('leftHand')
    const head = vrm.humanoid?.getNormalizedBoneNode('head')
    return right && left && head ? new PropRig(right, left, head, vrm.scene) : null
  }

  private handPoint(out: THREE.Vector3, side: 'right' | 'left', inHand: THREE.Vector3): THREE.Vector3 {
    const hand = side === 'right' ? this.right : this.left
    hand.updateWorldMatrix(true, false)
    out.copy(inHand)
    if (side === 'right') out.x *= -1
    return hand.localToWorld(out)
  }

  anchorInto(out: THREE.Vector3, anchor: Anchor, hold: Hold = 'upright'): THREE.Vector3 {
    const grip = hold === 'palm' ? PALM : FIST
    if (anchor === 'right' || anchor === 'left') return this.handPoint(out, anchor, grip)
    if (anchor === 'mid') {
      this.handPoint(out, 'right', grip)
      return out.lerp(this.handPoint(other, 'left', grip), 0.5)
    }
    if (anchor === 'mouth') {
      this.head.updateWorldMatrix(true, false)
      return this.head.localToWorld(out.copy(LIPS))
    }
    if (anchor === 'head') return this.head.getWorldPosition(out)
    if (anchor === 'floor') return out.copy(this.home)
    return out.set(this.root.position.x, 0, this.root.position.z)
  }

  /** Metres between her fists. */
  get span(): number {
    return this.handPoint(handAt, 'right', FIST).distanceTo(this.handPoint(other, 'left', FIST))
  }

  private turnInto(out: THREE.Quaternion, anchor: Anchor, hold: Hold): THREE.Quaternion {
    if (anchor === 'head') return this.head.getWorldQuaternion(out)
    if (hold === 'upright') return out.identity()
    if (hold === 'across') {
      this.handPoint(handAt, 'right', FIST)
      this.handPoint(other, 'left', FIST)
      return out.setFromUnitVectors(UP, other.sub(handAt).normalize())
    }
    const hand = anchor === 'left' ? this.left : this.right
    return hand.getWorldQuaternion(out).multiply(HOLD_TURN[hold])
  }

  /** Puts a prop in place; `offset` is in the prop's own axes. */
  place(prop: THREE.Object3D, anchor: Anchor, hold: Hold, offset?: Vec, tilt?: Vec): void {
    this.anchorInto(prop.position, anchor, hold)
    this.turnInto(prop.quaternion, anchor, hold)
    if (tilt) prop.quaternion.multiply(tiltOf(tilt))
    if (offset) prop.position.add(shift.set(...offset).applyQuaternion(prop.quaternion))
  }
}

const tiltEuler = new THREE.Euler()
const tiltTurn = new THREE.Quaternion()
const tiltOf = (tilt: Vec) => tiltTurn.setFromEuler(tiltEuler.set(...tilt))
