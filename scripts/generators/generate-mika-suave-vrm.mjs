/**
 * Mika Suave: skin candidata remodelada a partir do `mika.vrm` aprovado (NÃO substitui o padrão).
 * node scripts/generators/generate-mika-suave-vrm.mjs
 *
 * Deriva do modelo entregue — e não de `assets/mika-base.vrm` — porque a identidade a preservar é
 * a Mika Aurora (jaqueta arcade, acessórios, meias), que só existe no arquivo aprovado. A regra do
 * gerador da Haru ("mika.vrm nunca é entrada") protege a regeneração da Haru a partir da base
 * licenciada; aqui a derivação é explícita, determinística e mantém meta/licença VRMC_vrm intactos
 * (ver LICENSE-ASSETS.md). O alvo visual é anime: chanel azul com mecha entre os olhos, olhos
 * grandes, sombreado cel e roupa com volume de tricô.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compactGltf } from './haru-compact.mjs'
import { recodePng } from './haru-png.mjs'
import { subdividePrimitive } from './haru-subdivision.mjs'
import { gauss, smooth, warpNormal } from './haru-warp.mjs'
import { bobAxis, polar, restyleHair } from './suave-hair.mjs'
import { addHaikara } from './suave-outfits.mjs'
import { bodyNormalPng, facePng, hairPng, irisPng, knitPng, shineMatcapPng } from './suave-textures.mjs'
import { addTights } from './suave-tights.mjs'
import { seatOnSurface, skinToStrand } from './vrm-fit.mjs'

const require = createRequire(new URL('../../apps/desktop/package.json', import.meta.url))
const T = require('three')
const folder = new URL('../../apps/desktop/src/renderer/public/vrm/mika/', import.meta.url)
const source = readFileSync(new URL('mika.vrm', folder))
const jsonLength = source.readUInt32LE(12)
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength).toString())
let binary = Buffer.from(source.subarray(28 + jsonLength))

function data(index) {
  const a = gltf.accessors[index]
  const view = gltf.bufferViews[a.bufferView]
  const offset = view.byteOffset + (a.byteOffset ?? 0)
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
  if (!Type) throw new Error(`Componente GLTF não suportado: ${a.componentType}`)
  return new Type(binary.buffer, binary.byteOffset + offset, a.count * size)
}

function attribute(values, size) {
  const bytes = Buffer.from(values.buffer, values.byteOffset, values.byteLength)
  const offset = binary.length
  binary = Buffer.concat([binary, bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)])
  const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }) - 1
  const accessor = {
    bufferView,
    componentType: values instanceof Uint32Array ? 5125 : values instanceof Uint16Array ? 5123 : 5126,
    count: values.length / size,
    type: { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' }[size],
  }
  if (size === 3) {
    accessor.min = [Infinity, Infinity, Infinity]
    accessor.max = [-Infinity, -Infinity, -Infinity]
    values.forEach((v, i) => {
      accessor.min[i % 3] = Math.min(accessor.min[i % 3], v)
      accessor.max[i % 3] = Math.max(accessor.max[i % 3], v)
    })
  }
  return gltf.accessors.push(accessor) - 1
}

function blob(png) {
  const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: binary.length, byteLength: png.length }) - 1
  binary = Buffer.concat([binary, png, Buffer.alloc((4 - (png.length % 4)) % 4)])
  return bufferView
}
const imageIndex = (name) => gltf.images.findIndex((entry) => entry.name === name)
const imageBytes = (index) => {
  const view = gltf.bufferViews[gltf.images[index].bufferView]
  return Buffer.from(binary.subarray(view.byteOffset, view.byteOffset + view.byteLength))
}
function replaceImage(name, png) {
  const image = gltf.images[imageIndex(name)]
  image.bufferView = blob(png)
  image.name = `Suave_${name}`
}

/** Morphs VRoid são esparsos (sem bufferView): lê denso, regrava só os vértices que se movem. */
const morphs = {
  read(index) {
    const a = gltf.accessors[index]
    const dense = a.bufferView === undefined ? new Float32Array(a.count * 3) : Float32Array.from(data(index))
    if (!a.sparse) return dense
    const view = (ref, Type, length) =>
      new Type(
        binary.buffer,
        binary.byteOffset + gltf.bufferViews[ref.bufferView].byteOffset + (ref.byteOffset ?? 0),
        length,
      )
    const ids = view(
      a.sparse.indices,
      { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[a.sparse.indices.componentType],
      a.sparse.count,
    )
    const values = view(a.sparse.values, Float32Array, a.sparse.count * 3)
    for (const [i, vertex] of ids.entries()) dense.set(values.subarray(i * 3, i * 3 + 3), vertex * 3)
    return dense
  },
  write(dense) {
    const ids = []
    for (let i = 0; i < dense.length / 3; i++) if (dense[i * 3] || dense[i * 3 + 1] || dense[i * 3 + 2]) ids.push(i)
    const min = [0, 1, 2].map((k) => Math.min(0, ...ids.map((i) => dense[i * 3 + k])))
    const max = [0, 1, 2].map((k) => Math.max(0, ...ids.map((i) => dense[i * 3 + k])))
    const accessor = { componentType: 5126, count: dense.length / 3, type: 'VEC3', min, max }
    if (ids.length) {
      const values = Float32Array.from(ids.flatMap((i) => [dense[i * 3], dense[i * 3 + 1], dense[i * 3 + 2]]))
      const bytes = (array) => blob(Buffer.from(array.buffer, array.byteOffset, array.byteLength))
      accessor.sparse = {
        count: ids.length,
        indices: { bufferView: bytes(Uint32Array.from(ids)), componentType: 5125 },
        values: { bufferView: bytes(values) },
      }
    }
    return gltf.accessors.push(accessor) - 1
  },
}

// --- Warp de proporções em espaço de bind (esqueleto intacto: a forma muda ao redor dos ossos) ---

const HEAD = [0, 1.46, 0]
const EYE_Y = 1.444
const EYE_X = 0.043

/** Never above Mika Aurora's head size: she is an adult, and a bigger head on the same body read younger. */
function headScale([x, y, z], amount = 1) {
  return [
    HEAD[0] + (x - HEAD[0]) * (1 - 0.02 * amount),
    HEAD[1] + (y - HEAD[1]) * (1 - 0.02 * amount),
    HEAD[2] + (z - HEAD[2]) * (1 - 0.02 * amount),
  ]
}

function facePoint(point) {
  let [x, y, z] = eyeField(point)
  const front = smooth(z, 0.0, 0.05)
  // Maçã do rosto discreta: bochecha cheia rejuvenescia o rosto.
  const cheek = gauss(Math.abs(x), 0.052, 0.032) * gauss(y, 1.408, 0.038) * front
  x += Math.sign(x) * 0.002 * cheek
  z += 0.0015 * cheek
  // Mandíbula mais estreita e queixo alongado, de rosto adulto.
  const jaw = gauss(y, 1.378, 0.03) * front
  x *= 1 - jaw * 0.06
  y -= 0.005 * gauss(y, 1.358, 0.024) * front * (1 - smooth(Math.abs(x), 0.02, 0.06))
  // Testa macia: leve avanço no centro, sem quina de sobrancelha.
  z += 0.0025 * gauss(x, 0, 0.05) * gauss(y, 1.5, 0.05) * front
  return headScale([x, y, z])
}

/** Olho de anime: íris, cílios e a abertura na pele crescem juntos, senão a pálpebra cobre a íris. */
function eyeField([x, y, z]) {
  const cx = Math.sign(x || 1) * EYE_X
  const near = 1 - smooth(Math.hypot((x - cx) / 1.15, y - EYE_Y), 0.022, 0.042)
  return [cx + (x - cx) * (1 + 0.12 * near), EYE_Y + (y - EYE_Y) * (1 + 0.16 * near), z]
}
const eyePoint = (p) => {
  const [x, y, z] = eyeField(p)
  return headScale([x, y, z + 0.0015])
}

function hairPoint([x, y, z]) {
  const [sx, sy, sz] = headScale([x, y, z], 0.9)
  return [sx * 1.03, sy, sz]
}

function garmentPoint([x, y, z], kind) {
  if (kind === 'skirt') {
    // Dobras radiais que abrem para a barra + flare suave.
    const angle = Math.atan2(z, x)
    const open = 1 - smooth(y, 0.78, 1.02)
    const fold = 1 + 0.035 * Math.sin(angle * 14) * open + 0.03 * open
    // The waistband grows with the shirt tucked into it.
    const waist = 1 + 0.03 * smooth(y, 0.96, 1.03)
    return [x * fold * waist, y, z * fold * waist]
  }
  if (kind === 'jacket') {
    // Mangas com volume de tricô (infla a seção ao redor do eixo do braço em T) e torso menos casca.
    const sleeve = smooth(Math.abs(x), 0.14, 0.22)
    const torso = 1 - sleeve
    return [x * (1 + 0.035 * torso), 1.262 + (y - 1.262) * (1 + 0.09 * sleeve), z * (1 + 0.05 * torso + 0.12 * sleeve)]
  }
  if (kind === 'shirt') return [x * 1.02, y, z * 1.03]
  return [x, y, z]
}

function bodyPoint([x, y, z]) {
  // A pele sob o rosto acompanha a escala da cabeça; ombros descem um pouco (silhueta macia).
  if (y > 1.34) return headScale([x, y, z], smooth(y, 1.34, 1.42))
  const shoulder = gauss(y, 1.3, 0.045) * smooth(Math.abs(x), 0.09, 0.17)
  return [x + Math.sign(x) * 0.004 * shoulder, y - 0.006 * shoulder, z]
}

const FACE_WARPS = [
  [/^Eye(Iris|White|Highlight)/, eyePoint],
  // Segue a pele e fica à frente dela: no piscar, o cílio afundava na bochecha e o olho sumia.
  [/^FaceEyeline/, ([x, y, z]) => facePoint([x, y, z]).map((v, axis) => (axis === 2 ? v + 0.0035 : v))],
  [/^FaceBrow/, ([x, y, z]) => headScale([x, y + 0.012, z + 0.002])],
  [/^FaceMouth/, ([x, y, z]) => headScale([x * 1.04, 1.384 + (y - 1.384) * 1.12, z + 0.001])],
]

function warpFor(meshName, materialName) {
  if (meshName === 'Face') return FACE_WARPS.find(([pattern]) => pattern.test(materialName))?.[1] ?? facePoint
  if (meshName === 'Hair' || /HairBack/.test(materialName)) return hairPoint
  if (/^Aurora_(Barrette|Earpiece|Orbital|StarEarring)/.test(meshName)) return (p) => headScale(p)
  if (/CroppedJacket/.test(meshName)) return (p) => garmentPoint(p, 'jacket')
  if (/FittedShirt/.test(meshName)) return (p) => garmentPoint(p, 'shirt')
  if (/PleatedSkirt/.test(meshName)) return (p) => garmentPoint(p, 'skirt')
  if (meshName === 'Body') return bodyPoint
  return null
}

/** Morphs acompanham o warp: delta novo = warp(p+delta) - warp(p), senão a expressão deforma. */
function warpMorphChannel(warp, key, delta, positions, normals, base) {
  for (let i = 0; i < delta.length; i += 3) {
    if (!delta[i] && !delta[i + 1] && !delta[i + 2]) continue
    const origin = [positions[i], positions[i + 1], positions[i + 2]]
    const shifted = origin.map((v, axis) => v + delta[i + axis])
    const warped =
      key === 'POSITION'
        ? warp(shifted)
        : warpNormal(
            warp,
            origin,
            shifted.map((v, axis) => v - origin[axis] + normals[i + axis]),
          )
    delta.set(
      warped.map((v, axis) => v - base[i + axis]),
      i,
    )
  }
  return delta
}

function warpMorphs(primitive, warp, positions, normals, moved, shaded) {
  for (const target of primitive.targets ?? []) {
    for (const key of ['POSITION', 'NORMAL']) {
      if (target[key] === undefined) continue
      const base = key === 'POSITION' ? moved : shaded
      target[key] = morphs.write(warpMorphChannel(warp, key, morphs.read(target[key]), positions, normals, base))
    }
  }
}

function warpPrimitive(primitive, warp) {
  const positions = data(primitive.attributes.POSITION)
  const normals = data(primitive.attributes.NORMAL)
  const moved = new Float32Array(positions.length)
  const shaded = new Float32Array(normals.length)
  for (let i = 0; i < positions.length; i += 3) {
    const point = [positions[i], positions[i + 1], positions[i + 2]]
    moved.set(warp(point), i)
    shaded.set(warpNormal(warp, point, [normals[i], normals[i + 1], normals[i + 2]]), i)
  }
  warpMorphs(primitive, warp, positions, normals, moved, shaded)
  positions.set(moved)
  normals.set(shaded)
  fitBounds(gltf.accessors[primitive.attributes.POSITION], moved)
}

function fitBounds(accessor, positions) {
  accessor.min = [Infinity, Infinity, Infinity]
  accessor.max = [-Infinity, -Infinity, -Infinity]
  positions.forEach((v, i) => {
    accessor.min[i % 3] = Math.min(accessor.min[i % 3], v)
    accessor.max[i % 3] = Math.max(accessor.max[i % 3], v)
  })
}

// --- Corte curto: malha e ossos do cabelo encolhem pela mesma função ---

const skin = gltf.skins[0]
const jointIndex = (name) => {
  const index = skin.joints.findIndex((node) => gltf.nodes[node].name === name)
  if (index < 0) throw new Error(`Osso ausente: ${name}`)
  return index
}
const hairMesh = gltf.meshes.find((mesh) => mesh.name === 'Hair').primitives[0]
const channels = {
  positions: ['POSITION', 3, Float32Array],
  normals: ['NORMAL', 3, Float32Array],
  uvs: ['TEXCOORD_0', 2, Float32Array],
  joints: ['JOINTS_0', 4, Uint16Array],
  weights: ['WEIGHTS_0', 4, Float32Array],
}
const restyled = restyleHair(
  T,
  {
    ...Object.fromEntries(
      Object.entries(channels).map(([key, [name]]) => [key, data(hairMesh.attributes[name]).slice()]),
    ),
    indices: data(hairMesh.indices).slice(),
  },
  jointIndex,
)
for (const [key, [name, size, Type]] of Object.entries(channels))
  hairMesh.attributes[name] = attribute(Type.from(restyled[key]), size)
hairMesh.indices = attribute(Uint32Array.from(restyled.indices), 1)

const inverseBinds = data(skin.inverseBindMatrices).slice()
/** Reposiciona a corrente no bind sem girar os ossos; a posição local sai do pai já movido. */
function moveHairBone(node, parentWorld, root) {
  const slot = skin.joints.indexOf(node) * 16
  const world = new T.Matrix4().fromArray(inverseBinds, slot).invert()
  const position = new T.Vector3().setFromMatrixPosition(world).toArray()
  const origin = root ?? polar(position)
  world.setPosition(...hairPoint(bobAxis(position, origin)))
  gltf.nodes[node].translation = new T.Vector3()
    .setFromMatrixPosition(world)
    .applyMatrix4(parentWorld.clone().invert())
    .toArray()
  world.clone().invert().toArray(inverseBinds, slot)
  for (const child of gltf.nodes[node].children ?? []) moveHairBone(child, world, origin)
}
const headWorld = new T.Matrix4().fromArray(inverseBinds, jointIndex('J_Bip_C_Head') * 16).invert()
for (const child of gltf.nodes[skin.joints[jointIndex('J_Bip_C_Head')]].children)
  if (/^J_Sec_Hair1_/.test(gltf.nodes[child].name)) moveHairBone(child, headWorld)
skin.inverseBindMatrices = attribute(inverseBinds, 16)

for (const mesh of gltf.meshes) {
  for (const primitive of mesh.primitives) {
    const warp = warpFor(mesh.name, gltf.materials[primitive.material]?.name ?? '')
    if (warp) warpPrimitive(primitive, warp)
  }
}

// Meia-calça no lugar da meia escolar.
addTights(gltf, data, attribute)

// Subdivisão curva onde a silhueta aparece: rosto, boca e cabelo (a roupa já nasceu subdividida).
for (const mesh of gltf.meshes) {
  for (const primitive of mesh.primitives) {
    const material = gltf.materials[primitive.material]?.name ?? ''
    if (mesh.name === 'Face' && /^(Face_00|FaceMouth)/.test(material)) {
      subdividePrimitive(T, primitive, data, attribute, 1, morphs)
    } else if (mesh.name === 'Hair' || /HairBack/.test(material)) {
      subdividePrimitive(T, primitive, data, attribute, 1)
    }
  }
}

// Presilha e fone foram assentados no cabelo da Aurora; o corte curto tem outra superfície, que os engolia.
const FIT = { positions: 'POSITION', normals: 'NORMAL', joints: 'JOINTS_0', weights: 'WEIGHTS_0' }
const openPiece = (name) => {
  const { attributes, indices } = gltf.meshes[gltf.nodes.find((node) => node.name === name).mesh].primitives[0]
  const channels = Object.entries(FIT).map(([key, channel]) => [key, data(attributes[channel])])
  return { ...Object.fromEntries(channels), indices: data(indices), attributes }
}
const strands = [openPiece('Hair')]
const seats = [
  { names: ['Aurora_BarrettePearl', 'Aurora_BarretteSignal'], origin: [0, 1.47, -0.03], lift: -0.002 },
  { names: ['Aurora_Earpiece', 'Aurora_OrbitalEarpiece'], origin: [0, 1.444, -0.009], lift: -0.018, keepAngle: true },
]
for (const { names, origin, ...options } of seats) {
  const pieces = names.map(openPiece)
  seatOnSurface(pieces, strands, { origin, ...options })
  for (const piece of pieces) {
    skinToStrand(piece, strands, origin)
    fitBounds(gltf.accessors[piece.attributes.POSITION], piece.positions)
  }
}

// --- Texturas repintadas ---

const hair = hairPng()
replaceImage('Hair_00', hair)
gltf.images[imageIndex('HairBack_00')].bufferView = gltf.images[imageIndex('Suave_Hair_00')].bufferView
gltf.images[imageIndex('HairBack_00')].name = 'Suave_HairBack_00'
replaceImage('Face_00', facePng(imageBytes(imageIndex('Face_00'))))
replaceImage('EyeIris_00', irisPng(imageBytes(imageIndex('EyeIris_00'))))
replaceImage('Renewal_Jacket_print', knitPng(imageBytes(imageIndex('Renewal_Jacket_print'))))
replaceImage('Renewal_Sleeves_print', knitPng(imageBytes(imageIndex('Renewal_Sleeves_print'))))
replaceImage('Body_00_nml', bodyNormalPng(imageBytes(imageIndex('Body_00_nml'))))
// As demais texturas só recodificam mais apertadas, compensando o crescimento da malha.
for (const image of [...gltf.images]) {
  if (image.name && !image.name.startsWith('Suave_'))
    replaceImage(image.name, recodePng(imageBytes(imageIndex(image.name))))
}

// --- Trajes alternativos: escondidos no arquivo, revelados pelo look (vrm-look.ts) ---

const repeat = gltf.samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }) - 1
function addTexture(name, png) {
  gltf.images.push({ name: `Suave_${name}`, mimeType: 'image/png', bufferView: blob(png) })
  return gltf.textures.push({ source: gltf.images.length - 1, sampler: repeat }) - 1
}
addHaikara({ T, gltf, data, attribute, joint: jointIndex, addTexture })

// --- Materiais de anime (cel): `mikaCel` avisa o passe de runtime para não derreter a banda ---

const CEL = {
  eye: { toony: 0.95, shift: 1, rim: 0 },
  face: { toony: 0.95, shift: 0.5, rim: 0 },
  skin: { toony: 0.95, shift: -0.05, rim: 0, shade: [0.96, 0.72, 0.76] },
  hair: { toony: 0.95, shift: -0.08, rim: 0.12, shade: [0.5, 0.52, 0.8] },
  cloth: { toony: 0.93, shift: -0.05, rim: 0.05 },
  other: { toony: 0.93, shift: -0.05, rim: 0 },
}
const INK = { eye: [0, 0, 0], face: [0.2, 0.08, 0.14], skin: [0.2, 0.08, 0.14], hair: [0.02, 0.04, 0.2] }
function roleOf(name) {
  if (/^Eye(Iris|White|Highlight)/i.test(name)) return 'eye'
  if (/^Face_\d+_SKIN/i.test(name)) return 'face'
  if (/_SKIN$/i.test(name)) return 'skin'
  if (/_HAIR$/i.test(name)) return 'hair'
  if (/(_CLOTH$|^(Renewal_|Aurora_|Outfit_|Tops|Bottoms|Shoes))/i.test(name)) return 'cloth'
  return 'other'
}
gltf.images.push({ name: 'Suave_Shine', mimeType: 'image/png', bufferView: blob(shineMatcapPng()) })
const shineTexture = gltf.textures.push({ source: gltf.images.length - 1, sampler: gltf.textures[0].sampler }) - 1
for (const material of gltf.materials) {
  const toon = material.extensions?.VRMC_materials_mtoon
  if (!toon) continue
  const role = roleOf(material.name)
  const cel = CEL[role]
  material.extras = { ...material.extras, mikaCel: true }
  toon.shadingToonyFactor = cel.toony
  toon.shadingShiftFactor = cel.shift
  if (cel.shade) toon.shadeColorFactor = cel.shade
  toon.parametricRimColorFactor = [cel.rim * 0.5, cel.rim * 0.8, cel.rim]
  toon.outlineColorFactor = INK[role] ?? [0.07, 0.05, 0.14]
  if (role === 'hair') {
    toon.matcapTexture = { index: shineTexture }
    toon.matcapFactor = [1, 1, 1]
  }
}

// Mecha curta segura o corte: mais rígida, leve e com raio menor, senão os ombros a empurram para cima.
for (const spring of gltf.extensions.VRMC_springBone.springs.filter((entry) => entry.name === 'Hair')) {
  for (const joint of spring.joints) {
    joint.stiffness = Math.max(joint.stiffness, 1.1)
    joint.gravityPower = Math.min(joint.gravityPower, 0.03)
    joint.hitRadius = Math.min(joint.hitRadius, 0.01)
  }
}

// Colisores do cabelo acompanham o volume novo; springs e ossos ficam como estavam.
for (const collider of gltf.extensions.VRMC_springBone.colliders) {
  const volume = collider.shape.sphere ?? collider.shape.capsule
  if (volume) volume.radius *= 1.08
}

const meta = gltf.extensions.VRMC_vrm.meta
meta.name = 'Mika Suave — candidata'
meta.version = '2.0.0-candidata'
meta.authors.push('Mika project — remodelagem procedural a partir da Mika Aurora')
const preview = new URL('preview-suave.png', folder)
if (existsSync(preview) && meta.thumbnailImage !== undefined) {
  const thumbnail = readFileSync(preview)
  gltf.images[meta.thumbnailImage] = { mimeType: 'image/png', bufferView: blob(thumbnail) }
}

binary = compactGltf(gltf, binary)
const json = Buffer.from(JSON.stringify(gltf))
const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)])
const header = Buffer.alloc(20)
header.writeUInt32LE(0x46546c67, 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(28 + padded.length + binary.length, 8)
header.writeUInt32LE(padded.length, 12)
header.writeUInt32LE(0x4e4f534a, 16)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(binary.length, 0)
binHeader.writeUInt32LE(0x004e4942, 4)
const out = Buffer.concat([header, padded, binHeader, binary])
writeFileSync(new URL('mika-suave.vrm', folder), out)
const triangles = gltf.meshes.reduce(
  (sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + gltf.accessors[p.indices].count / 3, 0),
  0,
)
process.stdout.write(`mika-suave.vrm ${(out.length / 1048576).toFixed(2)} MB, ${triangles} triângulos\n`)
