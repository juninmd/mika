import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Contrato da Mika Suave, skin candidata gerada por `scripts/generators/generate-mika-suave-vrm.mjs`
 * a partir do `mika.vrm` aprovado: mesma identidade/esqueleto/expressões, geometria e texturas
 * remodeladas (chanel azul), materiais cel embutidos — e tamanho sob controle para uma companheira de desktop.
 */
interface Accessor {
  bufferView?: number
  byteOffset?: number
  count: number
  type: string
  componentType: number
  min?: number[]
  max?: number[]
  sparse?: { count: number; values: { bufferView: number; byteOffset?: number } }
}
interface Asset {
  accessors: Accessor[]
  bufferViews: { byteOffset?: number; byteLength: number }[]
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
  materials: {
    name: string
    extras?: { mikaCel?: boolean }
    extensions?: { VRMC_materials_mtoon?: { shadingToonyFactor?: number } }
  }[]
  nodes: { name: string }[]
  skins: { joints: number[]; inverseBindMatrices: number }[]
  images: { name?: string; bufferView: number }[]
  extensions: {
    VRMC_vrm: {
      specVersion: string
      meta: { name: string; authors: string[]; modification: string }
      humanoid: { humanBones: Record<string, unknown> }
      expressions: { preset: Record<string, unknown> }
      lookAt?: unknown
    }
    VRMC_springBone: { springs: unknown[]; colliders: unknown[] }
  }
}

const folder = 'apps/desktop/src/renderer/public/vrm/mika'
const bytes = readFileSync(resolve(`${folder}/mika-suave.vrm`))
const jsonEnd = 20 + bytes.readUInt32LE(12)
const asset: Asset = JSON.parse(bytes.subarray(20, jsonEnd).toString())
const binary = bytes.subarray(jsonEnd + 8)

function floats(accessor: Accessor): number[] {
  const components: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
  const view = accessor.sparse
    ? asset.bufferViews[accessor.sparse.values.bufferView]
    : asset.bufferViews[accessor.bufferView ?? 0]
  const count = (accessor.sparse?.count ?? accessor.count) * components[accessor.type]
  const offset = (view.byteOffset ?? 0) + (accessor.sparse?.values.byteOffset ?? accessor.byteOffset ?? 0)
  return Array.from({ length: count }, (_, i) => binary.readFloatLE(offset + i * 4))
}

describe('mika-suave.vrm — candidata remodelada', () => {
  it('preserva esqueleto, expressões, springs, lookAt e licença do modelo aprovado', () => {
    const vrm = asset.extensions.VRMC_vrm
    expect(vrm.specVersion).toBe('1.0')
    expect(Object.keys(vrm.humanoid.humanBones)).toHaveLength(54)
    expect(Object.keys(vrm.expressions.preset)).toHaveLength(18)
    for (const preset of ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'blink', 'aa', 'ih', 'ou', 'ee', 'oh']) {
      expect(vrm.expressions.preset).toHaveProperty(preset)
    }
    expect(vrm.lookAt).toBeDefined()
    expect(asset.extensions.VRMC_springBone.springs).toHaveLength(22)
    expect(asset.extensions.VRMC_springBone.colliders.length).toBeGreaterThan(0)
    expect(vrm.meta.authors).toContain('pixiv Inc.')
    expect(vrm.meta.modification).toBe('allowModificationRedistribution')
    expect(vrm.meta.name).toContain('Suave')
  })

  it('geometria mais densa que a Aurora, sem NaN e sem explodir o custo de runtime', () => {
    const triangles = asset.meshes.reduce(
      (sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + asset.accessors[p.indices].count / 3, 0),
      0,
    )
    expect(triangles).toBeGreaterThan(180_000)
    expect(triangles).toBeLessThan(260_000)
    expect(bytes.length).toBeLessThan(statSync(resolve(`${folder}/mika.vrm`)).size)
    for (const mesh of asset.meshes) {
      for (const primitive of mesh.primitives) {
        for (const channel of ['POSITION', 'NORMAL']) {
          const accessor = asset.accessors[primitive.attributes[channel]]
          if (accessor.min) expect(accessor.min.every(Number.isFinite), `${mesh.name}.${channel}`).toBe(true)
          expect(floats(accessor).every(Number.isFinite), `${mesh.name}.${channel}`).toBe(true)
        }
      }
    }
  })

  it('cabelo curto: malha e ossos das molas terminam no ombro, não nas costas', () => {
    const hair = asset.meshes.find((mesh) => mesh.name === 'Hair')
    const lowest = Math.min(
      ...(hair?.primitives ?? []).map((p) => asset.accessors[p.attributes.POSITION].min?.[1] ?? 0),
    )
    expect(lowest).toBeGreaterThan(1.26)
    // Osso que fica no comprimento antigo balança mechas que não existem mais e deforma o corte.
    const skin = asset.skins[0]
    const binds = floats(asset.accessors[skin.inverseBindMatrices])
    const bones = skin.joints
      .map((node, slot) => ({ name: asset.nodes[node].name, m: binds.slice(slot * 16, slot * 16 + 16) }))
      .filter(({ name }) => name.startsWith('J_Sec_Hair'))
    expect(bones.length).toBeGreaterThan(0)
    for (const { name, m } of bones) {
      const worldY = -(m[4] * m[12] + m[5] * m[13] + m[6] * m[14])
      expect(worldY, name).toBeGreaterThan(1.26)
    }
  })

  it('materiais de anime: banda dura marcada para o passe de runtime não derreter', () => {
    for (const material of asset.materials) {
      const toon = material.extensions?.VRMC_materials_mtoon
      expect(toon?.shadingToonyFactor, material.name).toBeGreaterThanOrEqual(0.9)
      expect(material.extras?.mikaCel, material.name).toBe(true)
    }
  })

  it('texturas repintadas presentes, com rosto e cabelo em resolução maior', () => {
    const names = asset.images.map((image) => image.name)
    for (const name of ['Suave_Hair_00', 'Suave_Face_00', 'Suave_EyeIris_00', 'Suave_Renewal_Jacket_print']) {
      expect(names).toContain(name)
    }
    const sizeOf = (name: string) => {
      const view = asset.bufferViews[asset.images.find((image) => image.name === name)?.bufferView ?? 0]
      const png = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
      return [png.readUInt32BE(16), png.readUInt32BE(20)]
    }
    expect(sizeOf('Suave_Hair_00')).toEqual([1024, 2048])
    expect(sizeOf('Suave_Face_00')).toEqual([2048, 2048])
    expect(sizeOf('Suave_EyeIris_00')).toEqual([2048, 1024])
  })
})
