import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

/**
 * Owner's rule (2026-12-24): Mika is an adult in every skin, by the standard of the main model.
 * A big head on narrow shoulders is what reads as a child, so both ratios are measured on the
 * shipped files against Mika Aurora. Fix the skin when this fails, never the comparison.
 */
interface Asset {
  accessors: { bufferView: number; byteOffset?: number; count: number }[]
  bufferViews: { byteOffset?: number; byteStride?: number }[]
  materials: { name: string }[]
  meshes: { primitives: { attributes: { POSITION: number }; material: number }[] }[]
  nodes: { name?: string; children?: number[]; mesh?: number; translation?: number[]; rotation?: number[] }[]
  extensions: { VRMC_vrm: { humanoid: { humanBones: Record<string, { node: number }> } } }
}

function readVrm(file: string) {
  const bytes = readFileSync(resolve('apps/desktop/src/renderer/public/vrm/mika', file))
  const jsonEnd = 20 + bytes.readUInt32LE(12)
  return { asset: JSON.parse(bytes.subarray(20, jsonEnd).toString()) as Asset, binary: bytes.subarray(jsonEnd + 8) }
}

/** World position of a humanoid bone in the rest pose. */
function bonePosition(asset: Asset, bone: string): Vector3 {
  const parents = new Map(asset.nodes.flatMap((node, i) => (node.children ?? []).map((child) => [child, i] as const)))
  const position = new Vector3()
  let node: number | undefined = asset.extensions.VRMC_vrm.humanoid.humanBones[bone].node
  while (node !== undefined) {
    const { rotation, translation } = asset.nodes[node]
    position.applyQuaternion(new Quaternion().fromArray(rotation ?? [0, 0, 0, 1]))
    position.add(new Vector3().fromArray(translation ?? [0, 0, 0]))
    node = parents.get(node)
  }
  return position
}

/** Heights of the vertices whose material matches, keeping only the ones in front of `minZ`. */
function heights({ asset, binary }: ReturnType<typeof readVrm>, material: RegExp, minZ: number): number[] {
  const primitives = asset.meshes
    .flatMap((mesh) => mesh.primitives)
    .filter((primitive) => material.test(asset.materials[primitive.material].name))
  return primitives.flatMap(({ attributes }) => {
    const accessor = asset.accessors[attributes.POSITION]
    const view = asset.bufferViews[accessor.bufferView]
    const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    const offsets = Array.from({ length: accessor.count }, (_, i) => start + i * (view.byteStride ?? 12))
    return offsets.filter((o) => binary.readFloatLE(o + 8) > minZ).map((o) => binary.readFloatLE(o + 4))
  })
}

function proportions(file: string) {
  const vrm = readVrm(file)
  const chin = heights(vrm, /Face_00_SKIN/, 0.03).reduce((low, y) => Math.min(low, y), Infinity)
  const crown = heights(vrm, /HAIR/, -Infinity).reduce((high, y) => Math.max(high, y), 0)
  const head = crown - chin
  const shoulders = bonePosition(vrm.asset, 'leftUpperArm').distanceTo(bonePosition(vrm.asset, 'rightUpperArm'))
  return { headsTall: crown / head, shouldersPerHead: shoulders / head }
}

describe('proporções adultas em todas as skins', () => {
  const adult = proportions('mika.vrm')

  it.each(['mika-mel.vrm', 'mika-suave.vrm'])('%s não fica mais infantil que a Mika Aurora', (file) => {
    const skin = proportions(file)
    expect(skin.headsTall).toBeGreaterThanOrEqual(adult.headsTall)
    expect(skin.shouldersPerHead).toBeGreaterThanOrEqual(adult.shouldersPerHead)
  })
})
