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

/** A posed garment, its triangles filed by the cubes they touch so that a query only looks at the ones on its way. */
export type Surface = { p: Float32Array; cubes: Map<number, number[]> }

const CUBE = 0.02
const cubeOf = (at: number) => Math.floor(at / CUBE)

/** Visits each cube, as one number, that the box around these points touches. Plain loops: it runs per triangle. */
function eachCube(p: ArrayLike<number>, i: number, j: number, k: number, visit: (cube: number) => void): void {
  const first = (axis: number) => cubeOf(Math.min(p[i + axis], p[j + axis], p[k + axis]))
  const last = (axis: number) => cubeOf(Math.max(p[i + axis], p[j + axis], p[k + axis]))
  const [endX, endY, endZ] = [last(0), last(1), last(2)]
  for (let x = first(0); x <= endX; x++)
    for (let y = first(1); y <= endY; y++) for (let z = first(2); z <= endZ; z++) visit((x * 2048 + y) * 2048 + z)
}

export function surfaceOf(mesh: THREE.SkinnedMesh): Surface {
  const p = skinnedPositions(mesh)
  const index = mesh.geometry.index?.array ?? []
  const cubes = new Map<number, number[]>()
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
    eachCube(p, i, j, k, (cube) => {
      const filed = cubes.get(cube)
      if (filed) filed.push(i, j, k)
      else cubes.set(cube, [i, j, k])
    })
  }
  return { p, cubes }
}

/** Corners of the triangles filed in the cubes that a segment goes through, from boxes around short pieces of it. */
export function cornersAlong({ cubes }: Surface, from: THREE.Vector3, to: THREE.Vector3): number[] {
  const pieces = Math.ceil(from.distanceTo(to) / CUBE) || 1
  const stops = Array.from({ length: pieces + 1 }, (_, n) => from.clone().lerp(to, n / pieces)).flatMap((at) => [...at])
  const along = new Set<number>()
  for (let n = 0; n < pieces * 3; n += 3) eachCube(stops, n, n + 3, n + 3, (cube) => along.add(cube))
  return [...along].flatMap((cube) => cubes.get(cube) ?? [])
}

/** Whether the segment passes through any triangle of a posed surface. */
export function pierces(from: THREE.Vector3, to: THREE.Vector3, surfaces: Surface[]): boolean {
  const [a, b, c, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const length = from.distanceTo(to)
  const ray = new THREE.Ray(from, to.clone().sub(from).normalize())
  return surfaces.some((surface) => {
    const { p } = surface
    const corners = cornersAlong(surface, from, to)
    for (let t = 0; t < corners.length; t += 3) {
      a.fromArray(p, corners[t])
      b.fromArray(p, corners[t + 1])
      c.fromArray(p, corners[t + 2])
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
