/** Acabamento anime aplicado em runtime aos MToon de qualquer VRM VRoid. */
import * as THREE from 'three'

type MToonLike = THREE.Material & {
  isMToonMaterial?: boolean
  isOutline?: boolean
  outlineWidthFactor?: number
  map?: THREE.Texture | null
  shadeMultiplyTexture?: THREE.Texture | null
  normalMap?: THREE.Texture | null
  emissiveMap?: THREE.Texture | null
  shadeColorFactor?: THREE.Color
  shadingShiftFactor?: number
  shadingToonyFactor?: number
  parametricRimColorFactor?: THREE.Color
  parametricRimFresnelPowerFactor?: number
  parametricRimLiftFactor?: number
  outlineColorFactor?: THREE.Color
  customProgramCacheKey: () => string
}

const EYE = /^Eye(Iris|White|Highlight)/i
const FACE_SKIN = /^Face_\d+_SKIN/i
const SKIN = /_SKIN$/i
const HAIR = /_HAIR$/i
const CLOTH = /(_CLOTH$|^(Renewal_|Aurora_|Haru_|Outfit_|Tops|Bottoms|Shoes))/i
/** Sombra no rosto só na borda: cortar bochecha e canto do olho é o que mais "desanimiza" um VRoid. */
export const FACE_SHADING_SHIFT_MIN = 0.5
/** Coral quente: pele com sombra cinza lê como boneco de plástico. */
const WARM_SKIN_HUE = 0.985
const WARM_SKIN_PULL = 0.75
const SKIN_SHADE_MIN_SATURATION = 0.38
/** Quanto o contorno engrossa na silhueta, onde a normal fica de lado para a câmera. */
export const SILHOUETTE_INK_BOOST = 0.6

const OUTLINE_ANCHOR = 'vec3 outlineOffset = outlineWidthFactor * worldNormalLength * objectNormal;'
const OUTLINE_PATCH = `${OUTLINE_ANCHOR}
    outlineOffset *= 1.0 + ( 1.0 - abs( normalize( transformedNormal ).z ) ) * ${SILHOUETTE_INK_BOOST.toFixed(2)};`

export type MaterialRole = 'eye' | 'face' | 'skin' | 'hair' | 'cloth' | 'other'

export function materialRole(rawName: string): MaterialRole {
  // O contorno do three-vrm leva o nome do material com " (Outline)" no fim.
  const name = rawName.replace(/ \(Outline\)$/, '')
  if (EYE.test(name)) return 'eye'
  if (FACE_SKIN.test(name)) return 'face'
  if (SKIN.test(name)) return 'skin'
  if (HAIR.test(name)) return 'hair'
  if (CLOTH.test(name)) return 'cloth'
  return 'other'
}

/** Puxa a sombra da pele para o coral mantendo a luminância autoral. */
export function warmSkinShade(color: THREE.Color): void {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)
  const delta = ((WARM_SKIN_HUE - hsl.h + 1.5) % 1) - 0.5
  const hue = (hsl.h + delta * WARM_SKIN_PULL + 1) % 1
  color.setHSL(hue, Math.max(hsl.s, SKIN_SHADE_MIN_SATURATION), hsl.l)
}

/**
 * Render suave: o VRoid autora `shadingToonyFactor` 0,7–0,88 (bandas duras de desenho), mas a
 * referência visual da Mika é um 3D macio, de gradiente contínuo. Derrubar o toony por papel troca a
 * banda por degradê sem tocar na geometria nem na textura — e nunca endurece um autor já suave.
 */
export const SOFT_TOONY: Record<MaterialRole, number> = {
  eye: 0.2,
  face: 0.25,
  skin: 0.3,
  hair: 0.35,
  cloth: 0.4,
  other: 0.45,
}
/** Piso do shift por papel: terminador mais aberto, menos metade do corpo em sombra chapada. */
const SOFT_SHIFT_MIN: Partial<Record<MaterialRole, number>> = { skin: 0.12, hair: 0.02, cloth: 0.05, other: 0 }
/** Rim paramétrico suave: azul-menta no cabelo (pontas azuis da Mika), lavanda discreta na roupa. */
const SOFT_RIM: Partial<Record<MaterialRole, [number, number, number]>> = {
  hair: [0.08, 0.26, 0.48],
  cloth: [0.07, 0.06, 0.16],
  other: [0.05, 0.05, 0.12],
}

function softenShading(material: MToonLike, role: MaterialRole): void {
  if (material.shadingToonyFactor !== undefined) {
    material.shadingToonyFactor = Math.min(material.shadingToonyFactor, SOFT_TOONY[role])
  }
  const shiftMin = SOFT_SHIFT_MIN[role]
  if (shiftMin !== undefined && material.shadingShiftFactor !== undefined) {
    material.shadingShiftFactor = Math.max(material.shadingShiftFactor, shiftMin)
  }
  const rim = SOFT_RIM[role]
  if (rim && material.parametricRimColorFactor) {
    // Só soma onde o autor deixou o rim apagado ou fraco; rim autoral forte fica.
    const current = material.parametricRimColorFactor
    current.setRGB(Math.max(current.r, rim[0]), Math.max(current.g, rim[1]), Math.max(current.b, rim[2]))
    if (material.parametricRimFresnelPowerFactor !== undefined) {
      material.parametricRimFresnelPowerFactor = Math.max(material.parametricRimFresnelPowerFactor, 2.5)
    }
    if (material.parametricRimLiftFactor !== undefined) {
      material.parametricRimLiftFactor = Math.max(material.parametricRimLiftFactor, 0.15)
    }
  }
}

/** Skin de anime: `extras.mikaCel` no glTF pede a banda dura autoral, sem o passe suave por cima. */
function isCelAuthored(material: MToonLike): boolean {
  return material.userData.mikaCel === true
}

function tuneRole(material: MToonLike, role: MaterialRole): void {
  if (!isCelAuthored(material)) softenShading(material, role)
  if (role === 'eye') {
    // Olho sempre iluminado: íris e brilho com sombra ficam opacos, sem vida.
    material.shadeColorFactor?.setRGB(1, 1, 1)
    material.shadingShiftFactor = 1
    material.parametricRimColorFactor?.setRGB(0, 0, 0)
  } else if (role === 'face') {
    material.shadingShiftFactor = Math.max(material.shadingShiftFactor ?? 0, FACE_SHADING_SHIFT_MIN)
    material.parametricRimColorFactor?.setRGB(0, 0, 0)
    if (material.shadeColorFactor) warmSkinShade(material.shadeColorFactor)
  } else if (role === 'skin' && material.shadeColorFactor) {
    warmSkinShade(material.shadeColorFactor)
  }
}

/** Traço que engrossa na silhueta e afina de frente: leitura de desenho, não de casca inflada. */
function patchOutline(material: MToonLike): void {
  const compile = material.onBeforeCompile
  const cacheKey = material.customProgramCacheKey
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader.replace(OUTLINE_ANCHOR, OUTLINE_PATCH)
  }
  material.customProgramCacheKey = () => `${cacheKey.call(material)},mika-silhouette-ink`
}

/**
 * Contorno sem preto duro: o VRoid autora quase-preto (0,01–0,04), que recorta a silhueta como
 * adesivo. Levantar para um azul-violeta escuro mantém o desenho e aproxima do render macio.
 */
const OUTLINE_FLOOR: Record<MaterialRole, [number, number, number]> = {
  eye: [0, 0, 0],
  face: [0.16, 0.1, 0.16],
  skin: [0.16, 0.1, 0.16],
  hair: [0.04, 0.06, 0.16],
  cloth: [0.06, 0.05, 0.13],
  other: [0.08, 0.08, 0.16],
}

function softenOutlineColor(material: MToonLike, role: MaterialRole): void {
  const color = material.outlineColorFactor
  if (!color) return
  const [r, g, b] = OUTLINE_FLOOR[role]
  color.setRGB(Math.max(color.r, r), Math.max(color.g, g), Math.max(color.b, b))
}

export function tuneAnimeMaterials(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MToonLike[]) {
      if (seen.has(material) || !material.isMToonMaterial) continue
      seen.add(material)
      const role = materialRole(material.name)
      if (material.isOutline) {
        patchOutline(material)
        softenOutlineColor(material, role)
      } else tuneRole(material, role)
      material.needsUpdate = true
    }
  })
}

/**
 * Espessura mínima do traço em pixels CSS. O VRoid autora o contorno em metros (0,4–0,7 mm), que com o
 * corpo inteiro na janela dá ~0,25 px: some, e o desenho de linha que a Live2D tem não existe. Pele leva
 * menos que roupa e cabelo, senão o queixo vira moldura.
 */
const INK_CSS_PX: Record<MaterialRole, number> = { eye: 0, face: 0.65, skin: 0.65, hair: 0.95, cloth: 0.95, other: 1 }
/** Teto em metros: numa janela minúscula o piso em pixels não pode virar contorno de desenho animado. */
const INK_MAX_WIDTH = 0.008
const AUTHORED_INK = 'mikaAuthoredInk'

/** Metros no mundo por pixel CSS, à distância do modelo. */
export function worldPerPixel(distance: number, fovDeg: number, cssHeight: number): number {
  return (2 * Math.max(0, distance) * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(1, cssHeight)
}

export function inkWidth(authored: number, role: MaterialRole, worldPerPx: number): number {
  const floor = Math.min(INK_MAX_WIDTH, INK_CSS_PX[role] * worldPerPx)
  return Math.max(authored, floor)
}

/** Dá ao contorno o piso em pixels de tela; guarda o valor autoral para reaplicar sem compor. */
export function applyOutlineInk(root: THREE.Object3D, worldPerPx: number): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MToonLike[]) {
      if (!material.isOutline || material.outlineWidthFactor === undefined) continue
      const authored = (material.userData[AUTHORED_INK] as number | undefined) ?? material.outlineWidthFactor
      material.userData[AUTHORED_INK] = authored
      material.outlineWidthFactor = inkWidth(authored, materialRole(material.name), worldPerPx)
    }
  })
}

const TEXTURE_SLOTS = ['map', 'shadeMultiplyTexture', 'normalMap', 'emissiveMap'] as const

/**
 * Filtragem anisotrópica e trilinear nos mapas com mipmap: de frente ou de lado, pele, rosto e cabelo
 * ficam nítidos em vez de borrar e cintilar quando a avatar se inclina.
 */
export function sharpenTextures(root: THREE.Object3D, anisotropy: number): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MToonLike[]) {
      for (const slot of TEXTURE_SLOTS) {
        const texture = material[slot]
        if (!texture?.generateMipmaps) continue
        texture.anisotropy = Math.max(texture.anisotropy, anisotropy)
        texture.minFilter = THREE.LinearMipmapLinearFilter
        texture.needsUpdate = true
      }
    }
  })
}
