/**
 * Mika Suave: skin candidata remodelada a partir do `mika.vrm` aprovado (NÃO substitui o padrão).
 * node scripts/generators/generate-mika-suave-vrm.mjs
 *
 * Deriva do modelo entregue — e não de `assets/mika-base.vrm` — porque a identidade a preservar é
 * a Mika Aurora (jaqueta arcade, acessórios, meias), que só existe no arquivo aprovado. A regra do
 * gerador da Haru ("mika.vrm nunca é entrada") protege a regeneração da Haru a partir da base
 * licenciada; aqui a derivação é explícita, determinística e mantém meta/licença VRMC_vrm intactos
 * (ver LICENSE-ASSETS.md). O alvo visual é a key art 3D: bochechas redondas, queixo suave, olhos
 * grandes, cabelo glossy preto→azul com fluxo lateral e roupa com volume de tricô.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compactGltf } from './haru-compact.mjs'
import { decodePng, encodePng, recodePng } from './haru-png.mjs'
import { subdividePrimitive } from './haru-subdivision.mjs'
import { gauss, smooth, warpNormal } from './haru-warp.mjs'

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

function headScale([x, y, z], amount = 1) {
  return [
    HEAD[0] + (x - HEAD[0]) * (1 + 0.035 * amount),
    HEAD[1] + (y - HEAD[1]) * (1 + 0.02 * amount),
    HEAD[2] + (z - HEAD[2]) * (1 + 0.03 * amount),
  ]
}

function facePoint([x, y, z]) {
  const front = smooth(z, 0.0, 0.05)
  // Bochechas redondas: empurra para fora e para frente na altura da maçã do rosto.
  const cheek = gauss(Math.abs(x), 0.052, 0.032) * gauss(y, 1.408, 0.038) * front
  x += Math.sign(x) * 0.0075 * cheek
  z += 0.0045 * cheek
  // Mandíbula mais estreita e queixo curto/redondo, como na key art.
  const jaw = gauss(y, 1.378, 0.03) * front
  x *= 1 - jaw * 0.06
  y += 0.007 * gauss(y, 1.358, 0.024) * front * (1 - smooth(Math.abs(x), 0.02, 0.06))
  // Testa macia: leve avanço no centro, sem quina de sobrancelha.
  z += 0.0025 * gauss(x, 0, 0.05) * gauss(y, 1.5, 0.05) * front
  return headScale([x, y, z])
}

function eyePoint([x, y, z], scaleX, scaleY, lift = 0) {
  const cx = Math.sign(x || 1) * EYE_X
  return headScale([cx + (x - cx) * scaleX, EYE_Y + lift + (y - EYE_Y) * scaleY, z + 0.0015])
}

function hairPoint([x, y, z]) {
  // Volume no topo e fluxo lateral nas pontas: o cabelo "voa" para os lados como na referência.
  const low = 1 - smooth(y, 1.05, 1.38)
  const side = smooth(Math.abs(x), 0.03, 0.13)
  x *= 1 + 0.05 * (1 - low) + 0.1 * low * side
  x += Math.sign(x) * 0.022 * low * side + Math.sin(y * 17 + Math.sign(x)) * 0.0035 * low
  z += (z < 0 ? -0.018 : 0.006) * low
  y -= 0.012 * low * side
  return headScale([x, y, z], 0.7)
}

function garmentPoint([x, y, z], kind) {
  if (kind === 'skirt') {
    // Dobras radiais que abrem para a barra + flare suave.
    const angle = Math.atan2(z, x)
    const open = 1 - smooth(y, 0.78, 1.02)
    const fold = 1 + 0.035 * Math.sin(angle * 14) * open + 0.03 * open
    return [x * fold, y, z * fold]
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
  [/^Eye(Iris|White|Highlight)/, (p) => eyePoint(p, 1.15, 1.17, 0.002)],
  [/^FaceEyeline/, (p) => eyePoint(p, 1.12, 1.1, 0.002)],
  [/^FaceBrow/, (p) => eyePoint(p, 1.08, 1.05, 0.005)],
  [/^FaceMouth/, ([x, y, z]) => headScale([x * 1.14, 1.384 + (y - 1.384) * 1.16, z + 0.001])],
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
  const accessor = gltf.accessors[primitive.attributes.POSITION]
  accessor.min = [Infinity, Infinity, Infinity]
  accessor.max = [-Infinity, -Infinity, -Infinity]
  moved.forEach((v, i) => {
    accessor.min[i % 3] = Math.min(accessor.min[i % 3], v)
    accessor.max[i % 3] = Math.max(accessor.max[i % 3], v)
  })
}

for (const mesh of gltf.meshes) {
  for (const primitive of mesh.primitives) {
    const warp = warpFor(mesh.name, gltf.materials[primitive.material]?.name ?? '')
    if (warp) warpPrimitive(primitive, warp)
  }
}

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

// --- Texturas repintadas ---

const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)))
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

function upscale(image, width, height) {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = ((x + 0.5) / width) * image.width - 0.5
      const sy = ((y + 0.5) / height) * image.height - 0.5
      const x0 = Math.max(0, Math.floor(sx))
      const y0 = Math.max(0, Math.floor(sy))
      const x1 = Math.min(image.width - 1, x0 + 1)
      const y1 = Math.min(image.height - 1, y0 + 1)
      const fx = Math.min(1, Math.max(0, sx - x0))
      const fy = Math.min(1, Math.max(0, sy - y0))
      const o = (y * width + x) * 4
      for (let c = 0; c < 4; c++) {
        const top =
          image.rgba[(y0 * image.width + x0) * 4 + c] * (1 - fx) + image.rgba[(y0 * image.width + x1) * 4 + c] * fx
        const bottom =
          image.rgba[(y1 * image.width + x0) * 4 + c] * (1 - fx) + image.rgba[(y1 * image.width + x1) * 4 + c] * fx
        rgba[o + c] = clamp255(top * (1 - fy) + bottom * fy)
      }
    }
  }
  return { width, height, rgba }
}

/** Cabelo: gradiente preto→azul com mechas finas e faixa de brilho ondulada, em 1024×2048. */
function hairPng() {
  const width = 1024
  const height = 2048
  const rgba = new Uint8Array(width * height * 4)
  const stops = [
    [0, [13, 14, 30]],
    [0.2, [16, 18, 40]],
    [0.5, [13, 17, 42]],
    [0.68, [15, 30, 82]],
    [0.84, [22, 60, 176]],
    [0.95, [34, 92, 240]],
    [1, [96, 184, 255]],
  ]
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1)
    const i = Math.max(
      1,
      stops.findIndex(([at]) => at >= v),
    )
    const [a, ca] = stops[i - 1]
    const [b, cb] = stops[Math.min(i, stops.length - 1)]
    const base = mix3(ca, cb, Math.min(1, Math.max(0, (v - a) / (b - a))))
    for (let x = 0; x < width; x++) {
      const u = x / width
      const strand = Math.sin(u * 420 + Math.sin(v * 11 + u * 46) * 2.4)
      const band = Math.exp(-(((v - 0.27 - Math.sin(u * 21) * 0.008) / 0.032) ** 2))
      let color = base.map((c) => c * (1 + strand * 0.075))
      color = mix3(color, [116, 140, 255], band * 0.42)
      color = mix3(color, [170, 220, 255], band * Math.max(0, strand) * 0.18)
      rgba.set([...color.map((c) => clamp255(Math.round(c / 3) * 3)), 255], (y * width + x) * 4)
    }
  }
  return encodePng(width, height, rgba)
}

/** Rosto em 2048²: blush em gradiente nas maçãs, nariz e lábio suaves sobre a pintura original. */
function facePng(png) {
  const image = upscale(decodePng(png), 2048, 2048)
  const { width, height, rgba } = image
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width
      const v = y / height
      const blush = Math.exp(-(((Math.abs(u - 0.5) - 0.21) / 0.085) ** 2 + ((v - 0.645) / 0.065) ** 2)) * 0.27
      const nose = Math.exp(-(((u - 0.5) / 0.012) ** 2) - ((v - 0.672) / 0.02) ** 2) * 0.1
      const lip = Math.exp(-(((u - 0.5) / 0.055) ** 2) - ((v - 0.757) / 0.012) ** 2) * 0.22
      const o = (y * width + x) * 4
      const warm = [255, 150, 148]
      for (let c = 0; c < 3; c++) {
        rgba[o + c] = clamp255(rgba[o + c] * (1 - blush - nose) + warm[c] * (blush + nose * 0.7))
        rgba[o + c] = clamp255(rgba[o + c] * (1 - lip) + [196, 96, 104][c] * lip)
      }
    }
  }
  return encodePng(width, height, rgba)
}

/** Íris em 2048×1024: saturação, raios radiais e anel de luz, sem apagar os reflexos pintados. */
function irisPng(png) {
  const image = upscale(decodePng(png), 2048, 1024)
  const { width, height, rgba } = image
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      const [r, g, b] = [rgba[o], rgba[o + 1], rgba[o + 2]]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const cx = x < width / 2 ? width * 0.25 : width * 0.75
      const dx = (x - cx) / (width * 0.11)
      const dy = (y - height * 0.52) / (height * 0.34)
      const radius = Math.hypot(dx, dy)
      const spokes = radius > 0.25 && radius < 1 ? Math.sin(Math.atan2(dy, dx) * 36) * 0.04 : 0
      const ring = Math.exp(-(((radius - 0.92) / 0.07) ** 2)) * 0.25
      const boost = 1.16 + spokes + ring
      rgba[o] = clamp255(lum + (r - lum) * boost)
      rgba[o + 1] = clamp255(lum + (g - lum) * boost)
      rgba[o + 2] = clamp255(lum + (b - lum) * boost)
    }
  }
  return encodePng(width, height, rgba)
}

/** Tricô sobre a estampa: trama fina multiplicada, mantendo os motivos pixel. */
function knitPng(png) {
  const { width, height, rgba } = decodePng(png)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Trama em período de 16px: lê como tricô e não destrói a compressão do PNG.
      const weave = Math.sin((x / 16) * Math.PI * 2) * 0.028 + (((x >> 3) + (y >> 3)) % 2 ? 0.012 : -0.012)
      const o = (y * width + x) * 4
      for (let c = 0; c < 3; c++) rgba[o + c] = clamp255(rgba[o + c] * (1 + weave))
    }
  }
  return encodePng(width, height, rgba)
}

const hair = hairPng()
replaceImage('Hair_00', hair)
gltf.images[imageIndex('HairBack_00')].bufferView = gltf.images[imageIndex('Suave_Hair_00')].bufferView
gltf.images[imageIndex('HairBack_00')].name = 'Suave_HairBack_00'
replaceImage('Face_00', facePng(imageBytes(imageIndex('Face_00'))))
replaceImage('EyeIris_00', irisPng(imageBytes(imageIndex('EyeIris_00'))))
replaceImage('Renewal_Jacket_print', knitPng(imageBytes(imageIndex('Renewal_Jacket_print'))))
replaceImage('Renewal_Sleeves_print', knitPng(imageBytes(imageIndex('Renewal_Sleeves_print'))))
/** Normal do corpo em 1024² renormalizada: o detalhe fino fica sob a roupa e custa 2,8 MB em 2048². */
function bodyNormalPng(png) {
  const image = upscale(decodePng(png), 1024, 1024)
  for (let o = 0; o < image.rgba.length; o += 4) {
    const v = [0, 1, 2].map((c) => image.rgba[o + c] / 127.5 - 1)
    const length = Math.hypot(...v) || 1
    for (let c = 0; c < 3; c++) image.rgba[o + c] = clamp255((v[c] / length + 1) * 127.5)
  }
  return encodePng(1024, 1024, image.rgba)
}
replaceImage('Body_00_nml', bodyNormalPng(imageBytes(imageIndex('Body_00_nml'))))
// As demais texturas só recodificam mais apertadas, compensando o crescimento da malha.
for (const image of [...gltf.images]) {
  if (image.name && !image.name.startsWith('Suave_'))
    replaceImage(image.name, recodePng(imageBytes(imageIndex(image.name))))
}

// --- Materiais suaves embutidos (mesmos valores do passe de runtime, para valer em qualquer viewer) ---

const SOFT = {
  eye: { toony: 0.2, shift: 1, rim: [0, 0, 0], outline: [0, 0, 0] },
  face: { toony: 0.25, shift: 0.5, rim: [0, 0, 0], outline: [0.16, 0.1, 0.16] },
  skin: { toony: 0.3, shift: 0.12, rim: [0, 0, 0], outline: [0.16, 0.1, 0.16] },
  hair: { toony: 0.35, shift: 0.02, rim: [0.08, 0.26, 0.48], outline: [0.04, 0.06, 0.16] },
  cloth: { toony: 0.4, shift: 0.05, rim: [0.07, 0.06, 0.16], outline: [0.06, 0.05, 0.13] },
  other: { toony: 0.45, shift: 0, rim: [0.05, 0.05, 0.12], outline: [0.08, 0.08, 0.16] },
}
function roleOf(name) {
  if (/^Eye(Iris|White|Highlight)/i.test(name)) return 'eye'
  if (/^Face_\d+_SKIN/i.test(name)) return 'face'
  if (/_SKIN$/i.test(name)) return 'skin'
  if (/_HAIR$/i.test(name)) return 'hair'
  if (/(_CLOTH$|^(Renewal_|Aurora_|Tops|Bottoms|Shoes))/i.test(name)) return 'cloth'
  return 'other'
}
for (const material of gltf.materials) {
  const toon = material.extensions?.VRMC_materials_mtoon
  if (!toon) continue
  const soft = SOFT[roleOf(material.name)]
  toon.shadingToonyFactor = Math.min(toon.shadingToonyFactor ?? 1, soft.toony)
  toon.shadingShiftFactor = Math.max(toon.shadingShiftFactor ?? 0, soft.shift)
  const rim = toon.parametricRimColorFactor ?? [0, 0, 0]
  toon.parametricRimColorFactor = rim.map((v, i) => Math.max(v, soft.rim[i]))
  toon.parametricRimFresnelPowerFactor = Math.max(toon.parametricRimFresnelPowerFactor ?? 0, 2.5)
  toon.parametricRimLiftFactor = Math.max(toon.parametricRimLiftFactor ?? 0, 0.15)
  const outline = toon.outlineColorFactor ?? [0, 0, 0]
  toon.outlineColorFactor = outline.map((v, i) => Math.max(v, soft.outline[i]))
  if (toon.outlineWidthFactor) toon.outlineWidthFactor *= 0.8
}

// Colisores do cabelo acompanham o volume novo; springs e ossos ficam como estavam.
for (const collider of gltf.extensions.VRMC_springBone.colliders) {
  const volume = collider.shape.sphere ?? collider.shape.capsule
  if (volume) volume.radius *= 1.08
}

const meta = gltf.extensions.VRMC_vrm.meta
meta.name = 'Mika Suave — candidata'
meta.version = '1.0.0-candidata'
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
