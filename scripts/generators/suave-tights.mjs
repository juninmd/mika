import { smooth } from './haru-warp.mjs'
import { outlineAround } from './vrm-fit.mjs'

/** Tights over the whole leg: the body's bare thigh, and the sock below it, where the body has no mesh. */
function tightsMaterial(gltf, skin) {
  const material = structuredClone(skin)
  material.name = 'Suave_Tights'
  material.pbrMetallicRoughness = { baseColorFactor: [0.03, 0.035, 0.085, 1], metallicFactor: 0 }
  const toon = material.extensions.VRMC_materials_mtoon
  delete toon.shadeMultiplyTexture
  toon.shadeColorFactor = [0.012, 0.012, 0.04]
  return gltf.materials.push(material) - 1
}

/** The sock's elastic drew a ledge across the knee; as tights it slips under the thigh with no edge. */
function blendKnee(socks, positions, data) {
  for (const { primitives } of socks) {
    const pieces = primitives.map((primitive) => data(primitive.attributes.POSITION))
    const top = Math.max(...pieces.map((p) => p.reduce((high, v, i) => (i % 3 === 1 ? Math.max(high, v) : high), 0)))
    const axis = { x: Math.sign(pieces[0][0]) * 0.077, z: 0 }
    const leg = positions.filter((_, i) => positions[i - (i % 3)] * axis.x > 0)
    const thigh = outlineAround(leg, axis, [top - 0.012, top + 0.006])
    for (const p of pieces) {
      for (let i = 0; i < p.length; i += 3) {
        const [dx, dz] = [p[i] - axis.x, p[i + 2] - axis.z]
        const radius = Math.hypot(dx, dz)
        const excess = Math.max(0, radius - thigh(p[i], p[i + 2]) + 0.003) * smooth(p[i + 1], top - 0.07, top - 0.01)
        p[i] -= (dx / radius) * excess
        p[i + 2] -= (dz / radius) * excess
      }
    }
  }
}

/** Moves the leg triangles below the skirt line to a primitive of their own. */
export function addTights(gltf, data, attribute) {
  const { primitives } = gltf.meshes.find((mesh) => mesh.name === 'Body')
  const body = primitives.find((primitive) => gltf.materials[primitive.material].name === 'Body_00_SKIN')
  const positions = data(body.attributes.POSITION)
  const indices = data(body.indices)
  blendKnee(
    gltf.nodes.filter((node) => /KnitSock/.test(node.name)).map((node) => gltf.meshes[node.mesh]),
    positions,
    data,
  )
  const Index = positions.length / 3 > 0xffff ? Uint32Array : Uint16Array
  const skinFaces = []
  const legFaces = []
  const onLeg = (v) => positions[v * 3 + 1] < 0.9 && Math.abs(positions[v * 3]) < 0.25
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [...indices.subarray(i, i + 3)]
    ;(triangle.every(onLeg) ? legFaces : skinFaces).push(...triangle)
  }
  const material = tightsMaterial(gltf, gltf.materials[body.material])
  body.indices = attribute(Index.from(skinFaces), 1)
  for (const { name, primitives: socks } of gltf.meshes)
    if (/KnitSock/.test(name)) for (const sock of socks) sock.material = material
  // Same vertices, own object: the compactor renumbers each primitive's attributes in place.
  primitives.push({
    ...body,
    attributes: { ...body.attributes },
    indices: attribute(Index.from(legFaces), 1),
    material,
  })
}
