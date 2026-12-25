/** Bends an arm or a leg so its end reaches a world point; the end keeps the world orientation it is given. */
import * as THREE from 'three'
import { solveTwoBoneInto } from './vrm-grip'

const root = new THREE.Vector3()
const mid = new THREE.Vector3()
const tip = new THREE.Vector3()
const newMid = new THREE.Vector3()
const newTip = new THREE.Vector3()
const swing = new THREE.Quaternion()
const world = new THREE.Quaternion()
const parent = new THREE.Quaternion()

/** Points `bone` from its current direction to a new one, in world space. Both vectors come back normalized. */
export function aim(bone: THREE.Object3D, current: THREE.Vector3, next: THREE.Vector3): void {
  swing.setFromUnitVectors(current.normalize(), next.normalize())
  bone.getWorldQuaternion(world).premultiply(swing)
  setWorldQuaternion(bone, world)
}

function setWorldQuaternion(bone: THREE.Object3D, turn: THREE.Quaternion): void {
  bone.parent?.getWorldQuaternion(parent)
  bone.quaternion.copy(parent.invert().multiply(turn))
  bone.updateWorldMatrix(false, true)
}

/** World matrices must be current on entry; they are on return. */
export function bendTwoBone(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  end: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  endTurn: THREE.Quaternion,
): void {
  root.setFromMatrixPosition(upper.matrixWorld)
  mid.setFromMatrixPosition(lower.matrixWorld)
  tip.setFromMatrixPosition(end.matrixWorld)
  solveTwoBoneInto(newMid, newTip, root, mid, tip, target, pole)
  aim(upper, mid.sub(root), root.subVectors(newMid, root))
  mid.setFromMatrixPosition(lower.matrixWorld)
  tip.setFromMatrixPosition(end.matrixWorld)
  aim(lower, tip.sub(mid), newTip.sub(newMid))
  setWorldQuaternion(end, endTurn)
}
