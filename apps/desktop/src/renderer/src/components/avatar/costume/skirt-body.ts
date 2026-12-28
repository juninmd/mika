/** What the skirt hangs on: the waist it is cut for and the legs that push it from inside. */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'

/** Above the hip bone (m): where the waistband sits. */
export const WAIST = 0.14
/** The waist is measured on a slice this thick (m) … */
const SLICE = 0.05
/** … and nothing further out than this is waist: hands, hair and coat tails are. */
const REACH = 0.17
/** Room (m) between the band and what she wears under it. */
const EASE = 0.008

/** An oval, seen from above. */
export interface Oval {
  x: number
  z: number
  /** How far forward its middle is. */
  middle: number
}
const TYPICAL: Oval = { x: 0.115, z: 0.095, middle: 0.005 }

const at = new THREE.Vector3()

/** Measured on the pose the model was made in, whatever she is doing now; `hips` is the hip bone in it, in the model's own space. */
export function measureWaist(model: THREE.Object3D, hips: THREE.Vector3): Oval {
  const box = new THREE.Box3()
  const toModel = model.matrixWorld.clone().invert()
  const place = new THREE.Matrix4()
  model.traverseVisible((object) => {
    const mesh = object as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || /hair|tail|sprig/i.test(mesh.name)) return
    const { position } = mesh.geometry.attributes
    place.multiplyMatrices(toModel, mesh.matrixWorld)
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(place).sub(hips)
      if (Math.abs(at.y - WAIST) < SLICE / 2 && Math.hypot(at.x, at.z) < REACH) box.expandByPoint(at)
    }
  })
  if (box.isEmpty()) return TYPICAL
  return {
    x: Math.max(box.max.x, -box.min.x) + EASE,
    z: (box.max.z - box.min.z) / 2 + EASE,
    middle: (box.max.z + box.min.z) / 2,
  }
}

/** Radius (m) of the leg at the hip, the knee and the ankle, plus the gap the cloth keeps. */
const GIRTH = [0.1, 0.078, 0.066] as const

interface Leg {
  bones: readonly THREE.Object3D[]
  joints: THREE.Vector3[]
}

export class SkirtLegs {
  private readonly legs: Leg[]

  constructor(vrm: VRM) {
    this.legs = (['left', 'right'] as const).map((side) => ({
      bones: (['UpperLeg', 'LowerLeg', 'Foot'] as const)
        .map((bone) => vrm.humanoid.getNormalizedBoneNode(`${side}${bone}`))
        .filter((bone) => bone !== null),
      joints: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    }))
  }

  /** Reads the legs into the skirt's own space. */
  read(toSkirt: THREE.Matrix4): void {
    for (const { bones, joints } of this.legs)
      bones.forEach((bone, i) => {
        joints[i].setFromMatrixPosition(bone.matrixWorld).applyMatrix4(toSkirt)
      })
  }

  /** How far (rad) both thighs are lifted: a lap, not a step. */
  get lap(): number {
    const lifts = this.legs.map(({ joints: [hip, knee] }) => Math.atan2(knee.z - hip.z, hip.y - knee.y))
    return Math.max(0, Math.min(...lifts))
  }

  /** Folds the legs back down with the skirt's lap, so that they are pushed against in the cloth's own space. */
  unfold(axis: THREE.Vector3, angle: number): void {
    if (angle === 0) return
    for (const { joints } of this.legs) for (const joint of joints) joint.applyAxisAngle(axis, angle)
  }

  /** Halfway between her knees. */
  kneeInto(out: THREE.Vector3): void {
    out.lerpVectors(this.legs[0].joints[1], this.legs[1].joints[1], 0.5)
  }

  /** From the middle of the skirt outward along (`dx`, `dz`), at this height: where the last leg ends. */
  edge(dx: number, dz: number, y: number, middle: number): number {
    let out = 0
    for (const { joints } of this.legs) {
      for (let i = 0; i < 2; i++) {
        const [from, to] = [joints[i], joints[i + 1]]
        const fall = from.y - to.y
        if (fall < 0.02) continue
        const along = (from.y - y) / fall
        if (along < -0.25 || along > 1.05) continue
        const share = Math.max(0, Math.min(1, along))
        const radius = GIRTH[i] + (GIRTH[i + 1] - GIRTH[i]) * share
        const x = from.x + (to.x - from.x) * share
        const z = from.z + (to.z - from.z) * share - middle
        const ahead = x * dx + z * dz
        const inside = radius * radius - (x * x + z * z - ahead * ahead)
        if (inside > 0) out = Math.max(out, ahead + Math.sqrt(inside))
      }
    }
    return out
  }
}
