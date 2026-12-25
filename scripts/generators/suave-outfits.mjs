/**
 * Trajes alternativos da Mika Suave: malhas `Outfit_<Traje>_*` escondidas dentro do mika-suave.vrm
 * e reveladas por um look (ver SUAVE_OUTFITS em vrm-look.ts).
 *
 * Haikara: quimono marfim florido, hakama vinho e laço discreto na nuca, em corte de mulher adulta: a barra cobre a canela.
 */
import { smooth } from './haru-warp.mjs'
import {
  collar,
  frontField,
  frontPanel,
  hakama,
  planarUv,
  ribbonLoop,
  ribbonTail,
  sash,
  sleeve,
  surface,
  underSleeve,
} from './suave-outfit-shapes.mjs'
import { hakamaPng, kimonoPrintPng } from './suave-outfit-textures.mjs'

const WORN = /^Renewal_(CroppedJacket|FittedShirt)/

/** Vértices das peças atuais: dão o caimento e os pesos de osso do traje novo. */
function wornPieces({ gltf, data }) {
  return gltf.meshes
    .filter((mesh) => WORN.test(mesh.name))
    .flatMap((mesh) => mesh.primitives)
    .map((primitive) => ({
      material: gltf.materials[primitive.material].name,
      positions: data(primitive.attributes.POSITION).slice(),
      normals: data(primitive.attributes.NORMAL).slice(),
      joints: data(primitive.attributes.JOINTS_0).slice(),
      weights: data(primitive.attributes.WEIGHTS_0).slice(),
      indices: data(primitive.indices).slice(),
    }))
}

/** Pesos do vértice vestido mais próximo: a peça nova dobra junto com o corpo, sem rig próprio. */
function nearestWeights(pieces) {
  return ([x, y, z]) => {
    let best = { distance: Infinity }
    for (const { positions: p, joints, weights } of pieces) {
      for (let i = 0; i < p.length; i += 3) {
        const distance = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2 + (p[i + 2] - z) ** 2
        if (distance < best.distance) best = { distance, joints, weights, at: (i / 3) * 4 }
      }
    }
    return [0, 1, 2, 3].map((k) => [best.joints[best.at + k], best.weights[best.at + k]])
  }
}

function topInfluences(entries) {
  const byJoint = new Map()
  for (const [joint, weight] of entries) if (weight > 0) byJoint.set(joint, (byJoint.get(joint) ?? 0) + weight)
  const top = [...byJoint].sort((a, b) => b[1] - a[1]).slice(0, 4)
  const total = top.reduce((sum, [, weight]) => sum + weight, 0)
  while (top.length < 4) top.push([0, 0])
  return top.map(([joint, weight]) => [joint, weight / total])
}

/** Hakama: cintura acompanha o tronco; na barra, a frente cobre coxa e joelho (sentar) e as costas pendem. */
function hakamaWeights(joint, torso) {
  return ([x, y, z]) => {
    const waist = smooth(y, 0.95, 1.06)
    const free = 1 - smooth(y, 0.7, 0.9)
    const front = smooth(z, -0.08, 0.07)
    const shin = 1 - smooth(y, 0.48, 0.62)
    // Sentada, o pano rodado com a coxa inteira armava uma tenda 9 cm acima dela e engolia as mãos.
    // Entre os joelhos o pano cai: preso às duas coxas, ele subia num bico.
    const between = 0.22 + 0.2 * (1 - smooth(Math.abs(x), 0, 0.09))
    const drape = between * smooth(front, 0.7, 1) * (1 - smooth(y, 0.68, 0.79)) * (1 - shin)
    const leg = free * (0.35 + 0.65 * front - drape)
    const knee = leg * front * 0.75 * shin
    const sway = free * 0.22 * (1 - front)
    const left = smooth(x, -0.11, 0.11)
    const part = Math.atan2(z, Math.abs(x)) < -0.75 ? 'Back' : 'Side'
    const sides = [
      ['L', left],
      ['R', 1 - left],
    ]
    return [
      ...torso([x, y, z]).map(([bone, weight]) => [bone, weight * waist]),
      [joint('J_Bip_C_Hips'), (1 - waist) * (1 - leg - sway)],
      ...sides.map(([name, share]) => [joint(`J_Bip_${name}_UpperLeg`), (leg - knee) * share]),
      ...sides.map(([name, share]) => [joint(`J_Bip_${name}_LowerLeg`), knee * share]),
      ...sides.map(([name, share]) => [joint(`J_Sec_${name}_TopsUpperLeg${part}`), sway * share]),
    ]
  }
}

function materialFactory(gltf) {
  const base = gltf.materials.find((entry) => entry.name === 'Renewal_arcade_Skirt')
  return (name, color, shade, { texture, doubleSided = false, outline = 0.0006 } = {}) => {
    const material = structuredClone(base)
    material.name = `Outfit_Haikara_${name}`
    material.doubleSided = doubleSided
    material.pbrMetallicRoughness = { baseColorFactor: [...color, 1] }
    const toon = material.extensions.VRMC_materials_mtoon
    toon.shadeColorFactor = shade
    toon.outlineWidthFactor = outline
    if (!outline) toon.outlineWidthMode = 'none'
    if (texture !== undefined) {
      material.pbrMetallicRoughness.baseColorTexture = { index: texture }
      toon.shadeMultiplyTexture = { index: texture }
    }
    return gltf.materials.push(material) - 1
  }
}

/** Costas e ombros do quimono: a malha da jaqueta, recolhida na cintura para caber sob o obi. */
function yokeGeometry(T, pieces) {
  const { positions, normals, indices } = pieces.find((piece) => piece.material === 'Renewal_Jacket')
  const moved = positions.slice()
  const uvs = []
  for (let i = 0; i < moved.length; i += 3) {
    const tuck = 1 - 0.16 * (1 - smooth(moved[i + 1], 1.125, 1.21))
    moved[i] *= tuck
    moved[i + 2] *= tuck
    // A ponta do ombro recolhe para dentro da cava da manga, senão as duas estampas se cruzam.
    const cap = 1 - 0.2 * smooth(Math.abs(moved[i]), 0.135, 0.155)
    moved[i + 1] = 1.274 + (moved[i + 1] - 1.274) * cap
    moved[i + 2] = -0.027 + (moved[i + 2] + 0.027) * cap
    uvs.push(...planarUv(moved[i], moved[i + 1]))
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(moved, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex([...indices])
  return geometry
}

function trianglesOf({ positions, indices }) {
  const vertex = (i) => [...positions.subarray(i * 3, i * 3 + 3)]
  return Array.from({ length: indices.length / 3 }, (_, i) => [0, 1, 2].map((k) => vertex(indices[i * 3 + k])))
}

export function addHaikara(kit) {
  const { T, gltf, attribute, joint, addTexture } = kit
  const pieces = wornPieces(kit)
  const torso = nearestWeights(pieces.filter((piece) => /Jacket|Inner/.test(piece.material)))
  // Faixa firme: com os pesos do corpo ela dobrava ao meio quando a Mika se curvava, e o laço sumia na dobra.
  const waist = () => [
    [joint('J_Bip_C_Spine'), 0.2],
    [joint('J_Bip_C_Chest'), 0.5],
    [joint('J_Bip_C_UpperChest'), 0.3],
  ]
  const arm = nearestWeights(pieces.filter((piece) => /Sleeves|Cuff|Jacket/.test(piece.material)))
  const head = () => [[joint('J_Bip_C_Head'), 1]]
  const front = frontField(pieces.flatMap(trianglesOf))
  const material = materialFactory(gltf)
  const print = addTexture('Outfit_Kimono', kimonoPrintPng())
  const m = {
    kimono: material('Kimono', [1, 1, 1], [0.72, 0.66, 0.82], { texture: print }),
    // Sem contorno: estas peças somem por dentro da manga, e o traço desenharia a interseção.
    seamless: material('KimonoSeamless', [1, 1, 1], [0.72, 0.66, 0.82], { texture: print, outline: 0 }),
    hakama: material('Hakama', [1, 1, 1], [0.5, 0.36, 0.52], {
      texture: addTexture('Outfit_Hakama', hakamaPng()),
      doubleSided: true,
    }),
    white: material('White', [0.96, 0.95, 0.98], [0.62, 0.6, 0.78], { doubleSided: true }),
    wine: material('Wine', [0.36, 0.022, 0.075], [0.15, 0.008, 0.05], { doubleSided: true }),
    coral: material('Lining', [0.86, 0.17, 0.2], [0.5, 0.06, 0.12]),
    gold: material('Gold', [0.9, 0.52, 0.12], [0.5, 0.22, 0.05]),
  }
  const add = (name, geometry, materialIndex, weigh) => {
    const position = geometry.attributes.position.array
    const [joints, weights] = [[], []]
    for (let i = 0; i < position.length; i += 3) {
      const influences = topInfluences(weigh([...position.subarray(i, i + 3)]))
      joints.push(...influences.map(([bone]) => bone))
      weights.push(...influences.map(([, weight]) => weight))
    }
    const mesh = {
      name: `Outfit_Haikara_${name}`,
      primitives: [
        {
          attributes: {
            POSITION: attribute(Float32Array.from(position), 3),
            NORMAL: attribute(Float32Array.from(geometry.attributes.normal.array), 3),
            TEXCOORD_0: attribute(Float32Array.from(geometry.attributes.uv.array), 2),
            JOINTS_0: attribute(Uint16Array.from(joints), 4),
            WEIGHTS_0: attribute(Float32Array.from(weights), 4),
          },
          indices: attribute(Uint32Array.from(geometry.index.array), 1),
          material: materialIndex,
        },
      ],
    }
    const node = { name: mesh.name, mesh: gltf.meshes.push(mesh) - 1, skin: 0 }
    const sibling = gltf.nodes.findIndex((entry) => entry.name === 'Renewal_PleatedSkirt')
    const added = gltf.nodes.push(node) - 1
    const siblings = gltf.nodes.find((entry) => entry.children?.includes(sibling))?.children ?? gltf.scenes[0].nodes
    siblings.push(added)
  }

  add('Yoke', yokeGeometry(T, pieces), m.seamless, torso)
  // Lado esquerdo dela por cima do direito, como se veste um quimono.
  for (const [side, lift] of [
    [-1, 0.002],
    [1, 0.013],
  ]) {
    const name = side > 0 ? 'Left' : 'Right'
    add(`Panel${name}`, frontPanel(T, front, side, lift), m.seamless, torso)
    add(`UnderCollar${name}`, collar(T, front, side, { lift: lift + 0.001, inset: 0.4 }), m.white, torso)
    add(`Collar${name}`, collar(T, front, side, { lift: lift + 0.004 }), m.wine, torso)
    add(`Sleeve${name}`, sleeve(T, side, {}), m.kimono, arm)
    add(`SleeveLining${name}`, sleeve(T, side, { from: 0.28, inset: 0.003 }), m.coral, arm)
    add(`SleeveHem${name}`, sleeve(T, side, { from: 0.484, to: 0.502, inset: -0.002 }), m.wine, arm)
    add(`UnderSleeve${name}`, underSleeve(T, side), m.white, arm)
  }
  add('Hakama', hakama(T), m.hakama, hakamaWeights(joint, torso))
  add('Obi', sash(T, 1.075, 1.155, 0.006), m.gold, waist)
  const belt = sash(T, 1.045, 1.125, 0.01)
  add('Belt', belt, m.wine, waist)
  addWaistBow({ T, add, m, waist, belt })
  addHeadBow({ T, add, m, head })
}

/** Ponto da frente da faixa numa altura: o laço assenta nela. */
function frontOf(belt) {
  const p = belt.attributes.position
  const points = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]).filter(([, , z]) => z > 0)
  return (x, y) => {
    const row = Math.min(...points.map((point) => Math.abs(point[1] - y)))
    const level = points.filter((point) => Math.abs(point[1] - y) < row + 1e-6).sort((a, b) => a[0] - b[0])
    const next = Math.max(
      1,
      level.findIndex((point) => point[0] >= x),
    )
    const [a, b] = [level[next - 1], level[next]]
    const t = (x - a[0]) / (b[0] - a[0] || 1)
    return a.map((value, k) => value + (b[k] - value) * t)
  }
}

function addWaistBow({ T, add, m, waist, belt }) {
  const front = frontOf(belt)
  const at = [0.03, 1.085, front(0.03, 1.085)[2] + 0.011]
  const size = { width: 0.05, height: 0.014, depth: 0.009 }
  const seated = (piece) => {
    const p = piece.translate(...at).attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + front(p.getX(i), p.getY(i))[2] - front(at[0], at[1])[2])
    return piece
  }
  for (const side of [-1, 1]) {
    const name = side > 0 ? 'Left' : 'Right'
    add(`WaistLoop${name}`, seated(ribbonLoop(T, side, size)), m.wine, waist)
  }
  add('WaistKnot', knot(T, 0.0095).translate(at[0], at[1], at[2] + 0.005), m.wine, waist)
  for (const [i, dx] of [-0.012, 0.016].entries()) {
    const path = [
      [at[0], at[1], at[2] + 0.002],
      [at[0] + dx * 0.6, 1.0, 0.16],
      [at[0] + dx, 0.93 - i * 0.03, 0.166],
    ]
    add(`WaistTail${i}`, ribbonTail(T, path, 0.017), m.wine, waist)
  }
}

function addHeadBow({ T, add, m, head }) {
  const at = [0, 1.5, -0.168]
  const size = { width: 0.07, height: 0.026, depth: 0.018 }
  for (const side of [-1, 1]) {
    const name = side > 0 ? 'Left' : 'Right'
    add(`HeadLoop${name}`, ribbonLoop(T, side, size).translate(...at), m.wine, head)
    const path = [
      [at[0], at[1], at[2] - 0.012],
      [side * 0.02, 1.45, -0.185],
      [side * 0.032, 1.36, -0.185],
    ]
    add(`HeadTail${name}`, ribbonTail(T, path, 0.028), m.wine, head)
  }
  add('HeadKnot', knot(T, 0.013).translate(...at), m.wine, head)
}

function knot(T, radius) {
  const point = (u, v) => {
    const [a, b] = [u * Math.PI * 2, (v - 0.5) * Math.PI * 0.999]
    return [Math.cos(b) * Math.cos(a) * radius, Math.sin(b) * radius * 1.15, Math.cos(b) * Math.sin(a) * radius * 0.8]
  }
  return surface(T, point, 14, 8, { flip: true })
}
