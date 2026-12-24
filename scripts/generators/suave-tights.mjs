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

/** Moves the leg triangles below the skirt line to a primitive of their own. */
export function addTights(gltf, data, attribute) {
  const { primitives } = gltf.meshes.find((mesh) => mesh.name === 'Body')
  const body = primitives.find((primitive) => gltf.materials[primitive.material].name === 'Body_00_SKIN')
  const positions = data(body.attributes.POSITION)
  const indices = data(body.indices)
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
