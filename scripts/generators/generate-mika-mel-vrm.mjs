/** Recria a Mika Mel (ex-Haru) sem alterar o VRM base. node scripts/generators/generate-mika-mel-vrm.mjs */

import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isLeg, sculptLeg } from './haru-anatomy.mjs'
import { addCardigan } from './haru-cardigan.mjs'
import { compactGltf } from './haru-compact.mjs'
import { addDress, torsoWeights } from './haru-dress.mjs'
import { animeFacePng, animeMouthPng } from './haru-face.mjs'
import { foldColor } from './haru-folds.mjs'
import { torsoSection } from './haru-garments.mjs'
import { broadenStrand, haruStylePoint } from './haru-hair.mjs'
import { legShell } from './haru-legwear.mjs'
import {
  angelRingColor,
  clothColor,
  HAIR_STOPS,
  hairStrokes,
  IRIS_STOPS,
  inkOutline,
  knitColor,
  PALETTE,
  recolorPng,
  ribColor,
  texturePng,
  toonMaterial,
} from './haru-materials.mjs'
import { addOutfits } from './haru-outfits.mjs'
import { recodePng } from './haru-png.mjs'
import { refineAnimeProportions } from './haru-proportions.mjs'
import { addShoes, tuckFoot } from './haru-shoes.mjs'
import { addSkirt, rigSkirt, SEAM } from './haru-skirt.mjs'
import { embroidery } from './haru-skirt-trim.mjs'
import { LIMIT, tuneSprings } from './haru-springs.mjs'
import { subdividePrimitive } from './haru-subdivision.mjs'
import { addTail, hairMix, rigHair } from './haru-tails.mjs'
import { warpInPlace } from './haru-warp.mjs'

const require = createRequire(new URL('../../apps/desktop/package.json', import.meta.url))
const T = require('three')
const folder = new URL('../../apps/desktop/src/renderer/public/vrm/mika/', import.meta.url)
// Keep Haru regeneration pinned to the original licensed base. The shipped
// mika.vrm may be the approved Aurora model and must never become generator input.
const source = readFileSync(new URL('assets/mika-base.vrm', import.meta.url))
const jsonLength = source.readUInt32LE(12)
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength).toString())
let binary = Buffer.from(source.subarray(28 + jsonLength))
const bones = gltf.extensions.VRMC_vrm.humanoid.humanBones
const skin = gltf.skins[0]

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
function texture(name, png) {
  const source = gltf.images.push({ name, mimeType: 'image/png', bufferView: blob(png) }) - 1
  return { index: gltf.textures.push({ source }) - 1 }
}
const imageBytes = (index) => {
  const view = gltf.bufferViews[gltf.images[index].bufferView]
  return Buffer.from(binary.subarray(view.byteOffset, view.byteOffset + view.byteLength))
}
/** Substitui a imagem em uso (mesmo índice), para que todo material que a referencia receba a nova. */
function replaceImage(name, png) {
  const image = gltf.images.find((entry) => entry.name === name)
  image.bufferView = blob(png)
  image.name = `Haru_${name}`
}
const imageIndex = (name) => gltf.images.findIndex((entry) => entry.name === name)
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
const material = (name, palette, options) => gltf.materials.push(toonMaterial(name, palette, options)) - 1

const clothMap = texture('Haru_WovenCloth', texturePng(512, 512, clothColor))
const knitMap = texture('Haru_Knit', texturePng(1024, 1024, knitColor))
const ribMap = texture('Haru_Rib', texturePng(1024, 16, ribColor))
const foldMap = texture('Haru_BlouseFolds', texturePng(1024, 512, foldColor))
const embroideryMap = texture('Haru_Embroidery', texturePng(2048, 1024, embroidery(SEAM)))
const foldedCloth = { texture: foldMap, outline: 0.0009 }
const m = {
  blouse: material('Haru_Blouse', PALETTE.blouse, foldedCloth),
  cream: material('Haru_Cream', PALETTE.cream, { outline: 0.0006 }),
  sleeve: material('Haru_BlouseSleeve', PALETTE.blouse, { texture: clothMap, outline: 0.0009 }),
  knit: material('Haru_Knit', PALETTE.knit, { texture: knitMap, outline: 0.0011 }),
  rib: material('Haru_Rib', PALETTE.rib, { texture: ribMap, outline: 0.0009 }),
  stockings: material('Haru_Stockings', PALETTE.stockings, { outline: 0.0007, rim: 0.35 }),
  skirt: material('Haru_SkirtCloth', PALETTE.embroidered, { texture: embroideryMap, outline: 0.0009, rim: 0.07 }),
  ruffle: material('Haru_SkirtRuffle', PALETTE.skirt, { texture: clothMap, outline: 0.0009 }),
  ribbon: material('Haru_Ribbon', PALETTE.ribbon, { outline: 0.0008, rim: 0.3 }),
  bow: material('Haru_SkirtBow', PALETTE.bow, { outline: 0.0007, rim: 0.2 }),
  pearl: material('Haru_Pearl', PALETTE.pearl, { outline: 0.0004, rim: 0.4 }),
  button: material('Haru_Button', PALETTE.shoes, { outline: 0.0004 }),
  shoe: material('Haru_ShoeLeather', PALETTE.shoes, { outline: 0.0008, rim: 0.35 }),
  sole: material('Haru_ShoeSole', PALETTE.sole, { outline: 0.0006 }),
}

// Olhos: a íris VRoid (pupila, reflexos pintados) ganha o âmbar da Haru pela luminância.
replaceImage('EyeIris_00', recolorPng(imageBytes(imageIndex('EyeIris_00')), IRIS_STOPS))
replaceImage('Face_00', animeFacePng(imageBytes(imageIndex('Face_00'))))
replaceImage('FaceMouth_00', animeMouthPng(imageBytes(imageIndex('FaceMouth_00'))))
for (const name of ['Hair_00', 'HairBack_00']) {
  replaceImage(name, recolorPng(imageBytes(imageIndex(name)), HAIR_STOPS, hairStrokes))
}
const angelRing = texture('Haru_AngelRing', texturePng(256, 256, angelRingColor))
for (const mat of gltf.materials) {
  const toon = mat.extensions?.VRMC_materials_mtoon
  if (!toon) continue
  if (/SKIN$/.test(mat.name)) {
    inkOutline(mat, mat.name.startsWith('Face') ? 0.0007 : 0.0006)
    toon.shadeColorFactor = [0.94, 0.7, 0.7]
    // Rosto anime quase sempre iluminado; a sombra dura fica para o pescoço sob o queixo.
    if (mat.name.startsWith('Face')) toon.shadingShiftFactor = 0.35
  } else if (/HAIR$/.test(mat.name)) {
    inkOutline(mat, 0.0007)
    toon.shadeColorFactor = [0.72, 0.42, 0.32]
    toon.parametricRimColorFactor = [0.16, 0.1, 0.06]
    toon.parametricRimFresnelPowerFactor = 3.5
    toon.matcapTexture = angelRing
    toon.matcapFactor = [0.5, 0.44, 0.36]
    mat.emissiveFactor = [0, 0, 0]
    delete mat.emissiveTexture
  }
}
const eyeliner = gltf.materials.find((mat) => mat.name.startsWith('FaceEyeline'))
eyeliner.pbrMetallicRoughness.baseColorFactor = [0.3, 0.12, 0.08, 1]
const brow = gltf.materials.find((mat) => mat.name.startsWith('FaceBrow'))
brow.pbrMetallicRoughness.baseColorFactor = [0.42, 0.2, 0.12, 1]

const chestWeights = torsoWeights(T)
function add(name, geometry, mat, bone, influence = bone === 'chest' ? chestWeights : undefined) {
  const g = geometry
  const count = g.attributes.position.count
  if (!g.attributes.uv) {
    g.setAttribute(
      'uv',
      new T.Float32BufferAttribute(
        Array.from({ length: count * 2 }, (_, i) =>
          i % 2 === 0
            ? g.attributes.position.getX(Math.floor(i / 2)) * 4
            : g.attributes.position.getY(Math.floor(i / 2)) * 4,
        ),
        2,
      ),
    )
  }
  const joints = new Uint16Array(count * 4)
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const mix = influence?.(g.attributes.position, i) ?? [[bone, 1]]
    for (const [slot, [joint, weight]] of mix.entries()) {
      joints[i * 4 + slot] = skin.joints.indexOf(typeof joint === 'number' ? joint : bones[joint].node)
      weights[i * 4 + slot] = weight
    }
  }
  const mesh =
    gltf.meshes.push({
      name,
      primitives: [
        {
          material: mat,
          indices: attribute(
            g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: count }, (_, i) => i),
            1,
          ),
          attributes: {
            POSITION: attribute(g.attributes.position.array, 3),
            NORMAL: attribute(g.attributes.normal.array, 3),
            JOINTS_0: attribute(joints, 4),
            WEIGHTS_0: attribute(weights, 4),
            ...(g.attributes.uv ? { TEXCOORD_0: attribute(g.attributes.uv.array, 2) } : {}),
          },
        },
      ],
    }) - 1
  const node = gltf.nodes.push({ name, mesh, skin: 0 }) - 1
  gltf.scenes[gltf.scene ?? 0].nodes.push(node)
}

// Chanel a partir das mechas VRoid: pontas afiladas e textura originais, dobradas até o queixo.
const hairPrimitive = gltf.meshes[2].primitives[0]
{
  const styled = [data(hairPrimitive.attributes.POSITION), data(hairPrimitive.attributes.NORMAL)]
  warpInPlace(haruStylePoint, ...styled)
  warpInPlace(broadenStrand, ...styled)
  // As molas do cabelo longo ficariam penduradas sem vértice nenhum.
  const physics = gltf.extensions.VRMC_springBone
  physics.springs = physics.springs.filter((spring) => spring.name !== 'Hair')
}
const hair = gltf.materials.push({ ...structuredClone(gltf.materials[hairPrimitive.material]), name: 'Haru_Tails' }) - 1
// Retira camiseta, shorts e tênis; corpo, mãos, morphs e rig originais permanecem no arquivo.
gltf.meshes[0].primitives = gltf.meshes[0].primitives.filter((p) => p.material === 0)
// Modela também a cintura da base, mantendo folga sob o tecido; shorts originais viram forro interno.
const wristBind = new T.Matrix4()
  .fromArray(data(skin.inverseBindMatrices), skin.joints.indexOf(bones.leftHand.node) * 16)
  .invert()
const coveredArmEnd = Math.abs(new T.Vector3().setFromMatrixPosition(wristBind).x) - 0.018
for (const primitive of gltf.meshes[0].primitives) {
  const vertices = data(primitive.attributes.POSITION)
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i],
      y = vertices[i + 1],
      z = vertices[i + 2]
    if (y > 0.89 && y < 1.255 && Math.abs(x) < 0.17) {
      const [width, front, back] = torsoSection(y)
      const radius = Math.hypot(x / (width * 0.84), z / ((z > 0 ? front : back) * 0.8))
      if (radius > 1) {
        vertices[i] /= radius
        vertices[i + 2] /= radius
      }
    } else if (y > 0.5 && y < 0.89 && Math.abs(x) < 0.2) {
      const slim = 1 - T.MathUtils.smoothstep(y, 0.5, 0.74) * 0.13
      const legCenter = Math.sign(x) * 0.077
      vertices[i] = legCenter + (x - legCenter) * slim
      vertices[i + 2] *= slim
    }
  }
  if (primitive.material === 0) {
    // Faces inteiramente sob o uniforme não precisam disputar profundidade com a roupa durante gestos.
    const indices = data(primitive.indices)
    const visible = []
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = [indices[i], indices[i + 1], indices[i + 2]]
      const covered = triangle.every((vertex) => {
        const offset = vertex * 3
        const y = vertices[offset + 1],
          x = Math.abs(vertices[offset])
        return (y > 0.71 && y < 1.335 && x < 0.2) || (y > 1.18 && y < 1.335 && x < coveredArmEnd)
      })
      if (!covered) visible.push(...triangle)
    }
    primitive.indices = attribute(Uint32Array.from(visible), 1)
  }
}

// Pernas esculpidas antes da subdivisão, para que a tesselação curva suavize joelho e panturrilha.
{
  const body = gltf.meshes[0].primitives.find((p) => p.material === 0)
  warpInPlace(sculptLeg, data(body.attributes.POSITION), data(body.attributes.NORMAL), isLeg)
  tuckFoot(data(body.attributes.POSITION), (x) => Math.sign(x) * 0.079)
}
for (const primitive of gltf.meshes[0].primitives) {
  if (primitive.material === 0) subdividePrimitive(T, primitive, data, attribute, 2)
}
// Densidade onde o contorno e o cel aparecem: silhueta do rosto, boca e mechas.
for (const primitive of gltf.meshes[1].primitives) {
  if (/^(Face_00|FaceMouth)/.test(gltf.materials[primitive.material].name)) {
    subdividePrimitive(T, primitive, data, attribute, 1, morphs)
  }
}
subdividePrimitive(T, hairPrimitive, data, attribute, 1)
const matrices = data(skin.inverseBindMatrices)
function bonePosition(name) {
  const index = skin.joints.indexOf(bones[name].node)
  return new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(matrices, index * 16).invert())
}
const bindMatrices = Array.from(matrices)
const hairSkin = gltf.skins[2]
const hairBind = Array.from(data(hairSkin.inverseBindMatrices))
/** `worn`: hair chains also join the skin of the original strands, so those can bend with them. */
function springChain(name, parent, points, worn = false) {
  let parentNode = typeof parent === 'number' ? parent : bones[parent].node
  let inverse = new T.Matrix4().fromArray(bindMatrices, skin.joints.indexOf(parentNode) * 16)
  const chain = points.map((point, i) => {
    const world = new T.Matrix4().makeTranslation(...point)
    const local = inverse.clone().multiply(world)
    const position = new T.Vector3(),
      rotation = new T.Quaternion(),
      scale = new T.Vector3()
    local.decompose(position, rotation, scale)
    const node =
      gltf.nodes.push({
        name: name + i,
        translation: position.toArray(),
        rotation: rotation.toArray(),
        scale: scale.toArray(),
        children: [],
      }) - 1
    gltf.nodes[parentNode].children ??= []
    gltf.nodes[parentNode].children.push(node)
    inverse = world.clone().invert()
    skin.joints.push(node)
    bindMatrices.push(...inverse.toArray())
    if (worn) {
      hairSkin.joints.push(node)
      hairBind.push(...inverse.toArray())
    }
    parentNode = node
    return { node }
  })
  gltf.extensions.VRMC_springBone.springs.push({ name, joints: chain })
  return chain.map((joint) => joint.node)
}
/**
 * Bone at `at` that turns with each source by its weight (VRMC_node_constraint), so what hangs from it
 * follows a raised thigh without being welded to it. One constraint per node: the shares are nested.
 */
function follower(name, at, sources) {
  const hips = bones.hips.node
  let parent = hips
  let inverse = new T.Matrix4().fromArray(matrices, skin.joints.indexOf(hips) * 16)
  for (const [source, weight] of sources) {
    const bone = bones[source].node
    const world = new T.Matrix4().fromArray(matrices, skin.joints.indexOf(bone) * 16).invert()
    world.setPosition(...at)
    const [position, rotation, scale] = [new T.Vector3(), new T.Quaternion(), new T.Vector3()]
    inverse.clone().multiply(world).decompose(position, rotation, scale)
    const node =
      gltf.nodes.push({
        name: name + source,
        translation: position.toArray(),
        rotation: rotation.toArray(),
        scale: scale.toArray(),
        children: [],
        extensions: {
          VRMC_node_constraint: { specVersion: '1.0', constraint: { rotation: { source: bone, weight } } },
        },
      }) - 1
    gltf.nodes[parent].children.push(node)
    inverse = world.invert()
    skin.joints.push(node)
    bindMatrices.push(...inverse.toArray())
    parent = node
  }
  return parent
}
const skirtWeights = rigSkirt(springChain, follower)
addDress({ T, add, m, springChain, bonePosition })
addSkirt({ T, add, m, skirtWeights })
addCardigan({ T, add, m, torsoMix: chestWeights, skirtWeights, bonePosition })
{
  const chains = rigHair(springChain)
  const positions = data(hairPrimitive.attributes.POSITION)
  const joints = data(hairPrimitive.attributes.JOINTS_0)
  const weights = data(hairPrimitive.attributes.WEIGHTS_0)
  for (let i = 0; i < positions.length / 3; i++) {
    const mix = hairMix(chains, positions.subarray(i * 3, i * 3 + 3))
    for (let slot = 0; slot < 4; slot++) {
      const [bone, weight] = mix[slot] ?? ['head', 0]
      joints[i * 4 + slot] = hairSkin.joints.indexOf(typeof bone === 'number' ? bone : bones[bone].node)
      weights[i * 4 + slot] = weight
    }
  }
  addTail({ T, add, hair, ribbon: m.ribbon, springChain })
  hairSkin.inverseBindMatrices = attribute(new Float32Array(hairBind), 16)
}
const footX = (x) => bonePosition(x > 0 ? 'leftFoot' : 'rightFoot').x
addShoes({ T, add, m, footX })
addOutfits({ T, add, material, clothMap, skirtWeights, hair: data(hairPrimitive.attributes.POSITION) })
skin.inverseBindMatrices = attribute(new Float32Array(bindMatrices), 16)
// Colisores locais do tronco e das coxas, compartilhados pelas peças que realmente os tocam.
const physics = gltf.extensions.VRMC_springBone
function collider(name, bone, from, to, radius) {
  const inverse = new T.Matrix4().fromArray(bindMatrices, skin.joints.indexOf(bones[bone].node) * 16)
  const local = (p) => new T.Vector3(...p).applyMatrix4(inverse).toArray()
  const index =
    physics.colliders.push({
      node: bones[bone].node,
      shape: { capsule: { offset: local(from), tail: local(to), radius } },
    }) - 1
  return physics.colliderGroups.push({ name, colliders: [index] }) - 1
}
gltf.extensionsUsed.push(LIMIT)
const neckAt = (up) => [0, bonePosition('neck').y + up, bonePosition('neck').z]
tuneSprings(physics.springs, {
  // The cardigan's back, which hangs well outside the ribcage: without it the ponytail sinks into the knit.
  back: [
    collider('Haru_BackCollider', 'chest', [-0.075, 1.25, -0.005], [0.075, 1.25, -0.005], 0.092),
    collider('Haru_BackCollider', 'chest', [-0.055, 1.14, 0], [0.055, 1.14, 0], 0.096),
    collider('Haru_BackCollider', 'spine', [-0.045, 1.03, 0], [0.045, 1.03, 0], 0.1),
    collider('Haru_BackCollider', 'hips', [-0.05, 0.93, 0], [0.05, 0.93, 0], 0.115),
  ],
  torso: [
    collider('Haru_TorsoCollider', 'chest', [0, 1.13, 0.03], [0, 1.225, 0.04], 0.088),
    collider('Haru_ShoulderCollider', 'chest', [-0.08, 1.255, 0], [0.08, 1.255, 0], 0.07),
  ],
  // Top and front of the knit beside the collar, where the side locks lie when she tilts her head.
  collar: [
    collider('Haru_CollarCollider', 'chest', [-0.11, 1.255, 0.02], [0.11, 1.255, 0.02], 0.077),
    collider('Haru_CollarCollider', 'chest', [-0.09, 1.198, 0.053], [0.09, 1.198, 0.053], 0.074),
    collider('Haru_NeckCollider', 'neck', neckAt(-0.03), neckAt(0.05), 0.065),
  ],
  head: [collider('Haru_HeadCollider', 'head', [0, 1.42, 0], [0, 1.5, 0], 0.075)],
  legs: [-1, 1].flatMap((side) => {
    const x = side * 0.077
    const name = side > 0 ? 'left' : 'right'
    return [
      // Starts toward the middle: over the hip joint it would puff the skirt out into the hanging hands.
      collider('Haru_ThighCollider', `${name}UpperLeg`, [x * 0.5, 0.86, 0], [x, 0.53, 0], 0.088),
      // One lap, highest in the middle: in a dip between the thighs the front chains slid past each other,
      // which turned the cloth inside out, and dragged the rest over a rising knee.
      collider('Haru_LapCollider', `${name}UpperLeg`, [0, 0.86, 0], [0, 0.53, 0], 0.096),
      // Wider at the knee: seated, it holds the cloth off the shin; standing, the hem is far outside it.
      collider('Haru_CalfCollider', `${name}LowerLeg`, [x, 0.5, 0], [x, 0.3, -0.01], 0.06),
      collider('Haru_KneeCollider', `${name}UpperLeg`, [x, 0.6, 0.01], [x, 0.51, 0.015], 0.1),
    ]
  }),
})
// Tights shared by every look, from the thigh down; the leg inside them is then cut away.
{
  const LEG_TOP = 0.8
  const primitive = gltf.meshes[0].primitives.find((p) => p.material === 0)
  const legs = {
    positions: data(primitive.attributes.POSITION),
    normals: data(primitive.attributes.NORMAL),
    joints: data(primitive.attributes.JOINTS_0),
    weights: data(primitive.attributes.WEIGHTS_0),
    indices: data(primitive.indices),
  }
  const shell = legShell(T, legs, LEG_TOP)
  add('Haru_Stockings', shell.geometry, m.stockings, 'hips', (_, i) =>
    shell.mix[i].map(([joint, w]) => [skin.joints[joint], w]),
  )
  const height = (v) => legs.positions[v * 3 + 1]
  const bare = []
  for (let i = 0; i < legs.indices.length; i += 3) {
    const triangle = legs.indices.subarray(i, i + 3)
    if (!triangle.every((v) => height(v) < 0.9)) bare.push(...triangle)
  }
  primitive.indices = attribute(Uint32Array.from(bare), 1)
}
replaceImage('Body_00', recodePng(imageBytes(imageIndex('Body_00'))))
refineAnimeProportions(T, gltf, binary)

gltf.extensions.VRMC_vrm.meta.name = 'Mika Mel'
gltf.extensions.VRMC_vrm.meta.version = '7.0.0'
gltf.extensions.VRMC_vrm.meta.authors.push('Mika project — procedural outfit and hairstyle')
const thumbnail = readFileSync(new URL('preview-mel.png', folder))
gltf.images[gltf.extensions.VRMC_vrm.meta.thumbnailImage] = {
  mimeType: 'image/png',
  bufferView: gltf.bufferViews.push({ buffer: 0, byteOffset: binary.length, byteLength: thumbnail.length }) - 1,
}
binary = Buffer.concat([binary, thumbnail, Buffer.alloc((4 - (thumbnail.length % 4)) % 4)])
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
writeFileSync(new URL('mika-mel.vrm', folder), Buffer.concat([header, padded, binHeader, binary]))
