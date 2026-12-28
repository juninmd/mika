/** Turns the top she already wears into a checked blouse: same cut and same skinning, another cloth. */
import type { MToonMaterial } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { checkTexture } from './junina-prints'

/** Tops that take the check. Whoever comes in a kimono keeps it: it is flowered already. */
const BLOUSE = /^(Renewal_CroppedJacket|Haru_Blouse|Outfit_Maid_Sleeve)/
/** Side of the repeat (m): two squares each way. */
const REPEAT = 0.052
/** Past this distance (m) from the middle, in the T-pose, it is sleeve. */
const SHOULDER = 0.125
/** Radius (m) the print is unrolled from: exact at the waist and the forearm, close enough elsewhere. */
const TORSO = 0.105
const SLEEVE = 0.045

/** The print unrolled round the torso, or round the sleeve; each triangle on its own, so no seam smears it. */
export function unrolled(corners: readonly THREE.Vector3[]): number[] {
  const middle = (corners[0].x + corners[1].x + corners[2].x) / 3
  const sleeve = Math.abs(middle) > SHOULDER
  const angles = corners.map(({ x, y, z }) => (sleeve ? Math.atan2(z + 0.02, y - 1.3) : Math.atan2(x, z)))
  const [first] = angles
  return corners.flatMap(({ x, y }, i) => {
    const near = angles[i] - Math.round((angles[i] - first) / (Math.PI * 2)) * Math.PI * 2
    return sleeve ? [x / REPEAT, (near * SLEEVE) / REPEAT] : [(near * TORSO) / REPEAT, y / REPEAT]
  })
}

function reprinted(source: THREE.BufferGeometry): THREE.BufferGeometry {
  // Morph targets and groups follow the same triangles.
  const geometry = source.index ? source.toNonIndexed() : source.clone()
  const { position } = geometry.attributes
  const uv = new Float32Array(position.count * 2)
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i + 2 < position.count; i += 3) {
    corners.forEach((corner, k) => {
      corner.fromBufferAttribute(position, i + k)
    })
    uv.set(unrolled(corners), i * 2)
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

function checked(material: THREE.Material, map: THREE.Texture): THREE.Material {
  const cloth = material.clone() as MToonMaterial
  if ((cloth as { isOutline?: boolean }).isOutline || !('shadeMultiplyTexture' in cloth)) return cloth
  cloth.map = map
  cloth.shadeMultiplyTexture = map
  cloth.normalMap = null
  cloth.emissiveMap = null
  cloth.color.set('white')
  cloth.shadeColorFactor.setRGB(0.72, 0.62, 0.7)
  cloth.emissive.setRGB(0, 0, 0)
  cloth.needsUpdate = true
  return cloth
}

interface Swap {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.Material | THREE.Material[]
}

export class CheckedBlouse {
  private readonly swaps: Swap[] = []
  private map: THREE.Texture | null = null

  putOn(model: THREE.Object3D): void {
    this.map ??= checkTexture()
    const { map } = this
    model.traverseVisible((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh || !BLOUSE.test(mesh.name)) return
      this.swaps.push({ mesh, geometry: mesh.geometry, material: mesh.material })
      mesh.geometry = reprinted(mesh.geometry)
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((material) => checked(material, map))
        : checked(mesh.material, map)
    })
  }

  takeOff(): void {
    for (const { mesh, geometry, material } of this.swaps) {
      mesh.geometry.dispose()
      for (const cloth of [mesh.material].flat()) cloth.dispose()
      mesh.geometry = geometry
      mesh.material = material
    }
    this.swaps.length = 0
    this.map?.dispose()
    this.map = null
  }
}
