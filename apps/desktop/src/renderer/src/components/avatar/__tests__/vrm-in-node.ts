import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { type VRM, VRMLoaderPlugin } from '@pixiv/three-vrm'
import { type VRMAnimation, VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** Loads the shipped avatars in Node and measures what their real physics does to the clothes. */
const PUBLIC = 'apps/desktop/src/renderer/public/vrm'

export type Json = {
  nodes: { name: string }[]
  extensions: { VRMC_springBone: { springs: { joints: { node: number; extensions?: unknown }[] }[] } }
}

/** A shipped file's bytes, as a fetch would hand them over. */
export function publicFile(path: string): ArrayBuffer {
  const file = readFileSync(resolve(PUBLIC, path))
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
}

/** Textures need a DOM to decode; the physics doesn't use them. `edit` rewrites the glTF JSON before loading. */
function withoutTextures(file: Buffer, edit?: (gltf: Json) => void): ArrayBuffer {
  const length = file.readUInt32LE(12)
  const gltf = JSON.parse(file.subarray(20, 20 + length).toString())
  edit?.(gltf)
  const strip = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    for (const [key, value] of Object.entries(node)) {
      if (/texture$/i.test(key) && typeof value === 'object') delete (node as Record<string, unknown>)[key]
      else strip(value)
    }
  }
  strip(gltf.materials)
  for (const key of ['textures', 'images', 'samplers']) delete gltf[key]
  delete gltf.extensions?.VRMC_vrm?.meta?.thumbnailImage
  let json = Buffer.from(JSON.stringify(gltf))
  json = Buffer.concat([json, Buffer.alloc((-json.length % 4) & 3, 0x20)])
  const rest = file.subarray(20 + length)
  const header = Buffer.alloc(20)
  header.write('glTF', 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(20 + json.length + rest.length, 8)
  header.writeUInt32LE(json.length, 12)
  header.write('JSON', 16)
  const out = Buffer.concat([header, json, rest])
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)
}

export async function load(
  path: string,
  edit?: (gltf: Json) => void,
): Promise<{ vrm?: VRM; vrmAnimations?: VRMAnimation[] }> {
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser))
  const data = path.endsWith('.vrm') ? withoutTextures(readFileSync(resolve(PUBLIC, path)), edit) : publicFile(path)
  const gltf = await loader.parseAsync(data, '')
  return gltf.userData
}

export function skinnedPositions(mesh: THREE.SkinnedMesh): Float32Array {
  const position = mesh.geometry.attributes.position
  const out = new Float32Array(position.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    mesh
      .applyBoneTransform(i, v.fromBufferAttribute(position, i))
      .applyMatrix4(mesh.matrixWorld)
      .toArray(out, i * 3)
  }
  return out
}

/** Cheap reject: the triangle's bounding box misses the segment's. */
function outside(p: Float32Array, i: number, j: number, k: number, lo: THREE.Vector3, hi: THREE.Vector3): boolean {
  for (let axis = 0; axis < 3; axis++) {
    const [x, y, z] = [p[i + axis], p[j + axis], p[k + axis]]
    if (Math.max(x, y, z) < lo.getComponent(axis) || Math.min(x, y, z) > hi.getComponent(axis)) return true
  }
  return false
}

/** A posed garment, its triangles filed by height so that a query only looks at the ones near it. */
export type Surface = { p: Float32Array; slabs: Map<number, number[]> }

const slabOf = (y: number) => Math.floor(y / 0.01)

export function surfaceOf(mesh: THREE.SkinnedMesh): Surface {
  const p = skinnedPositions(mesh)
  const index = mesh.geometry.index?.array ?? []
  const slabs = new Map<number, number[]>()
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
    const y = corners.map((corner) => p[corner + 1])
    for (let slab = slabOf(Math.min(...y)); slab <= slabOf(Math.max(...y)); slab++) {
      const filed = slabs.get(slab)
      if (filed) filed.push(...corners)
      else slabs.set(slab, corners.slice())
    }
  }
  return { p, slabs }
}

/** Whether the segment passes through any triangle of a posed surface. */
export function pierces(from: THREE.Vector3, to: THREE.Vector3, surfaces: Surface[]): boolean {
  const [a, b, c, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const lo = from.clone().min(to).subScalar(0.01)
  const hi = from.clone().max(to).addScalar(0.01)
  const length = from.distanceTo(to)
  const ray = new THREE.Ray(from, to.clone().sub(from).normalize())
  const heights = Array.from({ length: slabOf(hi.y) - slabOf(lo.y) + 1 }, (_, n) => slabOf(lo.y) + n)
  const near = surfaces.flatMap(({ p, slabs }) => heights.map((slab) => ({ p, corners: slabs.get(slab) ?? [] })))
  return near.some(({ p, corners }) => {
    for (let t = 0; t < corners.length; t += 3) {
      const [i, j, k] = [corners[t], corners[t + 1], corners[t + 2]]
      if (outside(p, i, j, k, lo, hi)) continue
      a.fromArray(p, i)
      b.fromArray(p, j)
      c.fromArray(p, k)
      if (ray.intersectTriangle(a, b, c, false, hit) && hit.distanceTo(from) <= length) return true
    }
    return false
  })
}

/** Joints of the matching spring chains whose segment (joint → child) passes through a garment. */
export function crossings(vrm: VRM, chains: RegExp, garments: THREE.SkinnedMesh[]): number {
  vrm.scene.updateMatrixWorld(true)
  const surfaces = garments.map(surfaceOf)
  return [...(vrm.springBoneManager?.joints ?? [])].filter(
    ({ bone, child }) =>
      child &&
      chains.test(bone.name) &&
      pierces(bone.getWorldPosition(new THREE.Vector3()), child.getWorldPosition(new THREE.Vector3()), surfaces),
  ).length
}
