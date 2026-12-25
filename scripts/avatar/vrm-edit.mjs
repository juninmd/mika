/** Opens a VRM for editing in place: mesh data in, mesh data out, everything else kept as it was. */
import { readFileSync, writeFileSync } from 'node:fs'
import { compactGltf } from '../generators/haru-compact.mjs'

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const CHANNELS = {
  positions: 'POSITION',
  normals: 'NORMAL',
  uvs: 'TEXCOORD_0',
  joints: 'JOINTS_0',
  weights: 'WEIGHTS_0',
}

export function editVrm(path) {
  const source = readFileSync(path)
  const jsonLength = source.readUInt32LE(12)
  const gltf = JSON.parse(source.subarray(20, 20 + jsonLength).toString())
  let binary = Buffer.from(source.subarray(28 + jsonLength))

  function read(index) {
    const accessor = gltf.accessors[index]
    const Type = TYPES[accessor.componentType]
    const start = (gltf.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    const length = accessor.count * SIZES[accessor.type]
    const bytes = Uint8Array.from(binary.subarray(start, start + length * Type.BYTES_PER_ELEMENT))
    return new Type(bytes.buffer)
  }

  /** Same accessor, new data: indices elsewhere in the file stay valid. */
  function write(index, values) {
    const accessor = gltf.accessors[index]
    const typed = TYPES[accessor.componentType].from(values)
    const bytes = Buffer.from(typed.buffer)
    const view = { buffer: 0, byteOffset: binary.length, byteLength: bytes.length }
    binary = Buffer.concat([binary, bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)])
    accessor.bufferView = gltf.bufferViews.push(view) - 1
    accessor.byteOffset = 0
    accessor.count = typed.length / SIZES[accessor.type]
    if (!accessor.min) return
    const axis = (k) => typed.filter((_, i) => i % 3 === k)
    accessor.min = [0, 1, 2].map((k) => axis(k).reduce((low, v) => Math.min(low, v), Infinity))
    accessor.max = [0, 1, 2].map((k) => axis(k).reduce((high, v) => Math.max(high, v), -Infinity))
  }

  /** Editable copy of every primitive of a mesh node; `save` writes back what changed. */
  function open(nodeName) {
    const mesh = gltf.meshes[gltf.nodes.find((node) => node.name === nodeName)?.mesh]
    if (!mesh) throw new Error(`Mesh not found: ${nodeName}`)
    return mesh.primitives.map((primitive) => ({
      ...Object.fromEntries(Object.entries(CHANNELS).map(([key, name]) => [key, read(primitive.attributes[name])])),
      indices: read(primitive.indices),
      save(...keys) {
        for (const key of keys)
          write(key === 'indices' ? primitive.indices : primitive.attributes[CHANNELS[key]], this[key])
      },
    }))
  }

  /** Drops the data nothing points to any more, or every edit would leave its old copy in the file. */
  function save(output) {
    binary = compactGltf(gltf, binary)
    const json = Buffer.from(JSON.stringify(gltf))
    const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)])
    const header = Buffer.alloc(20)
    header.write('glTF', 0)
    header.writeUInt32LE(2, 4)
    header.writeUInt32LE(28 + padded.length + binary.length, 8)
    header.writeUInt32LE(padded.length, 12)
    header.write('JSON', 16)
    const binHeader = Buffer.alloc(8)
    binHeader.writeUInt32LE(binary.length, 0)
    binHeader.write('BIN\0', 4)
    writeFileSync(output, Buffer.concat([header, padded, binHeader, binary]))
    process.stdout.write(`${output} ${((28 + padded.length + binary.length) / 1048576).toFixed(2)} MB\n`)
  }

  return { gltf, open, save }
}
