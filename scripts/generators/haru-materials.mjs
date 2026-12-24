/** Direção de arte da Haru Live2D: paleta, sombreado cel e texturas derivadas da base VRoid. */
import { decodePng, encodePng, texturePng } from './haru-png.mjs'

export { texturePng }

/**
 * Paleta quente (mel, vinho e champanhe): a Mika Aurora é fria (preto-azulado, ciano e pastel),
 * e a Haru lavanda com blazer grafite lia como uma variação dela.
 */
export const PALETTE = {
  ink: '#4a1e1c',
  blouse: ['#fff6e6', '#d3b3ab'],
  cream: ['#fffaf0', '#cdb4b4'],
  ribbon: ['#b8434f', '#742034'],
  knit: ['#fff0d8', '#d9ab92'],
  sock: ['#fff6e8', '#d6b3a6'],
  rib: ['#fbe3c2', '#cf9c82'],
  skirt: ['#ffffff', '#b98a9c'],
  hair: ['#f0c48e', '#b26f4c'],
  shoes: ['#8a4c30', '#4a2219'],
  sole: ['#3a1d1c', '#160909'],
}

const hex = (value) => [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16) / 255)
// glTF guarda fatores lineares; a paleta foi lida em sRGB.
const linear = (value) => hex(value).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))

const RIM_TINT = linear('#e8b49a')

/**
 * Anime shadows shift toward blue-violet and keep some light; darkening the same hue turned navy and
 * black cloth into flat silhouettes with no readable folds.
 */
function animeShade(lit, shade) {
  const cool = [0.9, 0.92, 1.12]
  return shade.map((c, i) => Math.min(1, Math.max(c, lit[i] * 0.42) * cool[i] + 0.004 * cool[i]))
}

/** MToon com fronteira de sombra dura e contorno bordô: o traço que define a leitura anime. */
export function toonMaterial(name, [lit, shade], { outline = 0.0009, texture, rim = 0.18 } = {}) {
  return {
    name,
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorFactor: [...linear(lit), 1],
      metallicFactor: 0,
      roughnessFactor: 1,
      ...(texture ? { baseColorTexture: texture } : {}),
    },
    extensions: {
      KHR_materials_unlit: {},
      VRMC_materials_mtoon: {
        specVersion: '1.0',
        shadeColorFactor: animeShade(linear(lit), linear(shade)),
        ...(texture ? { shadeMultiplyTexture: texture } : {}),
        shadingToonyFactor: 0.9,
        shadingShiftFactor: -0.1,
        giEqualizationFactor: 0.85,
        // A cool rim of fixed strength: scaled by the lit colour it vanished on navy and black cloth.
        parametricRimColorFactor: linear(lit).map((c, i) => (c * 0.5 + RIM_TINT[i]) * rim),
        parametricRimFresnelPowerFactor: 3.5,
        parametricRimLiftFactor: 0.04,
        rimLightingMixFactor: 1,
        outlineWidthMode: outline ? 'worldCoordinates' : 'none',
        outlineWidthFactor: outline,
        outlineColorFactor: linear(PALETTE.ink),
        outlineLightingMixFactor: 0.5,
      },
    },
  }
}

/** Reaplica o mesmo acabamento cel a um material existente da base, mantendo suas texturas. */
export function inkOutline(material, width) {
  const toon = material.extensions.VRMC_materials_mtoon
  toon.outlineWidthMode = 'worldCoordinates'
  toon.outlineWidthFactor = width
  toon.outlineColorFactor = linear(PALETTE.ink)
  toon.outlineLightingMixFactor = 0.5
  toon.shadingToonyFactor = 0.93
  toon.shadingShiftFactor = -0.1
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const smooth = (t, a, b) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

function ramp(stops, t) {
  const i = stops.findIndex(([at]) => at >= t)
  if (i <= 0) return stops[Math.max(0, i === -1 ? stops.length - 1 : 0)][1]
  const [a, ca] = stops[i - 1]
  const [b, cb] = stops[i]
  return mix(ca, cb, (t - a) / (b - a))
}

/** Troca a cor pela luminância: preserva desenho, reflexos e gradientes da pintura original. */
export function recolorPng(png, stops, detail) {
  const { width, height, rgba } = decodePng(png)
  const rgbStops = stops.map(([at, color]) => [at, hex(color).map((c) => c * 255)])
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    const lum = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) / 255
    let color = ramp(rgbStops, lum)
    if (detail) color = detail(color, (i % width) / width, Math.floor(i / width) / height)
    rgba.set(
      color.map((c) => Math.round(Math.max(0, Math.min(255, c)))),
      o,
    )
  }
  return encodePng(width, height, rgba)
}

export const IRIS_STOPS = [
  [0, '#1c0806'],
  [0.12, '#4a1410'],
  [0.3, '#a2381f'],
  [0.5, '#e07a2c'],
  [0.72, '#ffc768'],
  [1, '#fff8e6'],
]

/**
 * Luminância da base esticada para um loiro mel rosado, em rampa curta: o contraste da pintura
 * VRoid virava dezenas de riscos, e o visual anime é quase liso com um brilho.
 */
export const HAIR_STOPS = [
  [0.18, '#c4836c'],
  [0.3, '#e0a888'],
  [0.4, '#f0c39f'],
  [0.5, '#fde0c2'],
]

/** Mechas desenhadas à mão no estilo Live2D: poucos traços finos escuros e riscos claros. */
export function hairStrokes(color, u, v) {
  const wave = u + Math.sin(v * 7 + u * 13) * 0.004
  const dark = smooth(Math.cos(wave * Math.PI * 14) + Math.sin(wave * 57) * 0.08, 0.95, 0.995)
  const light = smooth(Math.cos((wave + 0.031) * Math.PI * 34), 0.985, 1) * smooth(v, 0.18, 0.3)
  const ring = Math.exp(-(((v - 0.27 - Math.sin(u * 19) * 0.012) / 0.028) ** 2)) * 0.55
  return mix(mix(color, [150, 76, 58], dark * 0.25), [255, 240, 214], Math.min(1, light * 0.35 + ring * 0.6))
}

/** Berry cotton with scattered little cream flowers and a lace stripe near the hem. */
export function blossomColor(u, v) {
  const [columns, rows] = [22, 7]
  const row = Math.floor(v * rows)
  const x = (((u * columns + (row % 2) * 0.5) % 1) + 1) % 1
  const y = v * rows - row
  const turn = Math.sin(row * 12.9 + Math.floor(u * columns + (row % 2) * 0.5) * 78.2) * 3
  const [dx, dy] = [(x - 0.5) * 1.05, y - 0.5]
  const radius = Math.hypot(dx, dy)
  const petal = 0.1 + 0.045 * Math.cos(Math.atan2(dy, dx) * 5 + turn)
  let color = mix([222, 122, 112], [200, 88, 96], smooth(1 - v, 0.2, 1))
  color = mix(color, [255, 232, 208], 0.92 * (1 - smooth(radius, petal - 0.02, petal + 0.02)))
  color = mix(color, [240, 176, 84], 1 - smooth(radius, 0.03, 0.05))
  return [...color, 255]
}

/** Chunky knit: soft vertical columns, with a twisted cable drawn every other one. */
export function knitColor(u, v) {
  const column = u * 8
  const x = column - Math.floor(column) - 0.5
  const cable = Math.floor(column) % 2 === 0
  const swing = Math.sin(v * Math.PI * 12) * 0.17
  const strand = Math.min(Math.abs(x - swing), Math.abs(x + swing))
  const twist = cable ? Math.exp(-((strand / 0.035) ** 2)) * 0.13 : 0
  const seam = Math.exp(-(((Math.abs(x) - 0.42) / 0.035) ** 2)) * 0.12
  const stitch = cable ? 0 : Math.max(0, Math.sin((v * 34 + Math.abs(x) * 3) * Math.PI * 2)) * 0.05
  const value = 255 * (1 - twist - seam - stitch)
  return [value, value * 0.985, value * 0.965, 255]
}

export function ribColor(u) {
  const value = 255 * (1 - 0.17 * smooth(Math.cos(u * Math.PI * 2 * 40), 0.2, 0.9))
  return [value, value * 0.98, value * 0.96, 255]
}

/** Tecido com trama muito sutil; o volume vem do cel, não de ruído. */
export function clothColor(u, v) {
  const weave = Math.sin(u * Math.PI * 512) * Math.sin(v * Math.PI * 512) * 3
  return [247 + weave, 247 + weave, 250 + weave, 255]
}

/**
 * Matcap (view-space normal lookup, added over the lit colour) with a soft arc near the top: the
 * anime "angel ring" highlight that slides over the hair as the head turns.
 */
export function angelRingColor(u, v) {
  const nx = u * 2 - 1
  const ny = 1 - v * 2
  const band = Math.exp(-(((ny - 0.55) / 0.065) ** 2)) * Math.max(0, 1 - (nx / 0.78) ** 4)
  const streak = 0.75 + 0.25 * Math.sin(nx * 38)
  const value = 255 * band * streak
  return [value, value * 0.94, value * 0.84, 255]
}
