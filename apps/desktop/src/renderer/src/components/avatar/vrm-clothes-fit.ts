/**
 * How far the clothes stand off the body around the hips, measured once from the model on screen: a
 * polar height map in the hips' own frame. Gestures are shared by every skin, a pencil skirt and a
 * hoop skirt alike, so the hands ask this map where the cloth is.
 */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'

const SECTORS = 24
const RING = 0.03
/** Covered span (m) around the hip bone: the hem of a long skirt up to the waistband. */
const BELOW = -0.66
const ABOVE = 0.15
const RINGS = Math.round((ABOVE - BELOW) / RING)

const point = new THREE.Vector3()
const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]

/** Bones whose cloth or hair is not part of the hips: sleeves, hands and long hair. */
function bonesApart(vrm: VRM): Set<THREE.Object3D> {
  const apart = new Set<THREE.Object3D>()
  for (const name of ['head', 'leftUpperArm', 'rightUpperArm'] as const) {
    vrm.humanoid.getRawBoneNode(name)?.traverse((bone) => apart.add(bone))
  }
  return apart
}

function heaviestBone(mesh: THREE.SkinnedMesh, vertex: number): THREE.Object3D | undefined {
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  let best = 0
  for (let k = 1; k < 4; k++) {
    if (skinWeight.getComponent(vertex, k) > skinWeight.getComponent(vertex, best)) best = k
  }
  return mesh.skeleton.bones[skinIndex.getComponent(vertex, best)]
}

export class ClothesFit {
  private readonly radius = new Float32Array(RINGS * SECTORS)

  /** Reads the visible meshes in their bind pose, so it does not matter how she stands now. */
  measure(vrm: VRM, hipsAtRest: THREE.Vector3): void {
    this.radius.fill(0)
    const apart = bonesApart(vrm)
    vrm.scene.traverseVisible((node) => {
      const mesh = node as THREE.SkinnedMesh
      if (mesh.isSkinnedMesh) this.addMesh(mesh, apart, hipsAtRest)
    })
    this.fillGaps()
  }

  private addMesh(mesh: THREE.SkinnedMesh, apart: Set<THREE.Object3D>, hips: THREE.Vector3): void {
    const { position } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const count = index?.count ?? position.count
    for (let t = 0; t + 2 < count; t += 3) {
      const first = index ? index.getX(t) : t
      const y = position.getY(first) - hips.y
      if (y < BELOW || y > ABOVE) continue
      const bone = heaviestBone(mesh, first)
      if (bone && apart.has(bone)) continue
      for (let k = 0; k < 3; k++) corners[k].fromBufferAttribute(position, index ? index.getX(t + k) : t + k).sub(hips)
      this.addTriangle()
    }
  }

  private addTriangle(): void {
    for (let k = 0; k < 3; k++) {
      this.add(corners[k])
      this.add(point.addVectors(corners[k], corners[(k + 1) % 3]).multiplyScalar(0.5))
    }
  }

  private add(at: THREE.Vector3): void {
    const ring = Math.floor((at.y - BELOW) / RING)
    if (ring < 0 || ring >= RINGS) return
    const cell = ring * SECTORS + (Math.floor(sectorOf(at.x, at.z)) % SECTORS)
    this.radius[cell] = Math.max(this.radius[cell], Math.hypot(at.x, at.z))
  }

  /** A coarse mesh leaves cells empty: they take the wider neighbour of their own ring. */
  private fillGaps(): void {
    const measured = this.radius.slice()
    for (let cell = 0; cell < measured.length; cell++) {
      if (measured[cell] > 0) continue
      const ring = Math.floor(cell / SECTORS) * SECTORS
      const at = (step: number) => measured[ring + ((cell - ring + step + SECTORS) % SECTORS)]
      this.radius[cell] = Math.max(at(-1), at(1))
    }
  }

  /** Distance from the hips' axis to the outside of the cloth, toward a point in the hips' frame. */
  radiusToward(x: number, y: number, z: number): number {
    const ring = (y - BELOW) / RING - 0.5
    const low = Math.floor(ring)
    return this.ringRadius(low, x, z) * (1 - (ring - low)) + this.ringRadius(low + 1, x, z) * (ring - low)
  }

  private ringRadius(ring: number, x: number, z: number): number {
    if (ring < 0 || ring >= RINGS) return 0
    const sector = sectorOf(x, z) - 0.5
    const low = Math.floor(sector)
    const at = (index: number) => this.radius[ring * SECTORS + ((index + SECTORS) % SECTORS)]
    return at(low) * (1 - (sector - low)) + at(low + 1) * (sector - low)
  }
}

/** 0..SECTORS around the vertical axis. */
function sectorOf(x: number, z: number): number {
  return ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * SECTORS
}
