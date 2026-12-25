import * as THREE from 'three'
import { HAT_COVERS } from './headpiece'

/** The head every headpiece is modelled on (Mika Aurora), in metres from the head bone: crown, and the oval under a hat's rim. */
const MODEL_HEAD = { crown: 0.226, halfWidth: 0.11, halfDepth: 0.1175, middle: -0.0055 }
/** From the crown down to where a hat's rim sits. */
const RIM_DROP = 0.086
/** The rim is measured on a slice this thick. */
const SLICE = 0.02

export interface HeadFit {
  position: THREE.Vector3
  scale: THREE.Vector3
}

const at = new THREE.Vector3()

function headBones(mesh: THREE.SkinnedMesh, head: THREE.Object3D): boolean[] {
  return mesh.skeleton.bones.map((bone) => {
    let node: THREE.Object3D | null = bone
    while (node && node !== head) node = node.parent
    return node === head
  })
}

function strongestBone(mesh: THREE.SkinnedMesh, vertex: number): number {
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  let best = 0
  for (let i = 1; i < 4; i++) if (skinWeight.getComponent(vertex, i) > skinWeight.getComponent(vertex, best)) best = i
  return skinIndex.getComponent(vertex, best)
}

/** Every point of hair, skin and pins that moves with the head and lies above `floor`, in the space of `frame`. */
function headPoints(model: THREE.Object3D, head: THREE.Object3D, frame: THREE.Object3D): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  model.updateMatrixWorld(true)
  frame.updateWorldMatrix(true, false)
  model.traverseVisible((object) => {
    const mesh = object as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || HAT_COVERS.test(mesh.name)) return
    const onHead = headBones(mesh, head)
    if (!onHead.includes(true)) return
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      if (!onHead[strongestBone(mesh, i)]) continue
      frame.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, at)))
      if (at.y > 0) points.push(at.clone())
    }
  })
  return points
}

/** Turns the measured head into the place and size of a headpiece made for `MODEL_HEAD`. */
export function fitHead(points: readonly THREE.Vector3[]): HeadFit {
  const crown = points.reduce((top, point) => Math.max(top, point.y), 0)
  const rimHeight = crown - RIM_DROP
  const rim = points.filter(({ y }) => SLICE / 2 > Math.abs(y - rimHeight))
  if (rim.length < 8) return { position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) }
  const box = new THREE.Box3().setFromPoints(rim as THREE.Vector3[])
  const x = Math.max(-box.min.x, box.max.x) / MODEL_HEAD.halfWidth
  const z = (box.max.z - box.min.z) / 2 / MODEL_HEAD.halfDepth
  const y = (x + z) / 2
  return {
    position: new THREE.Vector3(0, crown - MODEL_HEAD.crown * y, (box.max.z + box.min.z) / 2 - MODEL_HEAD.middle * z),
    scale: new THREE.Vector3(x, y, z),
  }
}

/** `head` is the skinned bone, `frame` the normalized one the headpiece rides. */
export const measureHead = (model: THREE.Object3D, head: THREE.Object3D, frame: THREE.Object3D): HeadFit =>
  fitHead(headPoints(model, head, frame))
