/** Texturas da Mika Suave: pintura procedural determinística sobre as artes do `mika.vrm`. */
import { decodePng, encodePng } from './haru-png.mjs'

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

/** Cabelo azul de anime: cor quase chapada, ponta mais clara e poucos traços finos de mecha. */
export function hairPng() {
  const width = 1024
  const height = 2048
  const rgba = new Uint8Array(width * height * 4)
  const stops = [
    [0, [40, 74, 178]],
    [0.55, [48, 92, 206]],
    [0.85, [66, 126, 236]],
    [1, [112, 178, 255]],
  ]
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1)
    const i = Math.max(
      1,
      stops.findIndex(([at]) => at >= v),
    )
    const [[a, ca], [b, cb]] = [stops[i - 1], stops[i]]
    const base = mix3(ca, cb, (v - a) / (b - a))
    for (let x = 0; x < width; x++) {
      const u = x / width
      const line = Math.sin(u * 150 + Math.sin(v * 5 + u * 30) * 1.2) > 0.965 ? 0.8 : 1
      rgba.set([...base.map((c) => clamp255(c * line)), 255], (y * width + x) * 4)
    }
  }
  return encodePng(width, height, rgba)
}

/** Anel de anjo de borda dura: faixa clara e um filete abaixo, presos à câmera pela normal (matcap). */
export function shineMatcapPng() {
  const size = 256
  const rgba = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1
      const v = (y + 0.5) / size
      const zigzag = Math.abs(((u * 9 + 100) % 1) - 0.5) * 0.05
      const reach = Math.max(0, 1 - (u / 0.72) ** 2)
      const band = Math.abs(v - 0.27 - zigzag) < 0.045 * reach
      const thread = Math.abs(v - 0.36 - zigzag) < 0.008 * reach
      const level = band ? 1 : thread ? 0.6 : 0
      rgba.set([...[96, 138, 190].map((c) => Math.round(c * level)), 255], (y * size + x) * 4)
    }
  }
  return encodePng(size, size, rgba)
}

/** Rosto em 2048²: pele limpa e blush compacto; os tracinhos de mangá vêm do runtime (`vrm-blush.ts`). */
export function facePng(png) {
  const image = upscale(decodePng(png), 2048, 2048)
  const { width, height, rgba } = image
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / width, y / height]
      const du = Math.abs(u - 0.5) - 0.2
      const dv = v - 0.648
      const blush = Math.exp(-((du / 0.07) ** 2 + (dv / 0.04) ** 2)) * 0.12
      const o = (y * width + x) * 4
      const color = mix3([...rgba.subarray(o, o + 3)], [255, 146, 150], blush)
      rgba.set(color.map(clamp255), o)
    }
  }
  return encodePng(width, height, rgba)
}

/** Íris em 2048×1024: topo escuro, base luminosa, aro nítido e dois brilhos de anime. */
export function irisPng(png) {
  const image = upscale(decodePng(png), 2048, 1024)
  const { width, height, rgba } = image
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cx = x < width / 2 ? width * 0.253 : width * 0.747
      const dx = (x - cx) / (width * 0.105)
      const dy = (y - height * 0.51) / (height * 0.125)
      const radius = Math.hypot(dx, dy)
      if (radius > 1.25) continue
      rgba.set(irisColor(dx, dy, radius).map(clamp255), (y * width + x) * 4)
    }
  }
  return encodePng(width, height, rgba)
}

function irisColor(dx, dy, radius) {
  const depth = Math.min(1, Math.max(0, (dy + 1) / 2))
  let color =
    depth < 0.5 ? mix3([12, 46, 104], [22, 122, 176], depth * 2) : mix3([22, 122, 176], [124, 244, 236], depth * 2 - 1)
  if (Math.hypot(dx, (dy - 0.62) / 0.55) < 0.48) color = mix3(color, [190, 255, 246], 0.55)
  if (Math.hypot(dx / 0.4, dy / 0.46) < 1) color = [8, 26, 66]
  if (radius > 0.88) color = [8, 28, 72]
  if (Math.hypot((dx + 0.36) / 0.3, (dy + 0.42) / 0.3) < 1) color = [255, 255, 255]
  if (Math.hypot(dx - 0.42, dy - 0.42) < 0.15) color = [236, 255, 255]
  return color
}

/** Tricô sobre a estampa: trama fina multiplicada, mantendo os motivos pixel. */
export function knitPng(png) {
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

/** Normal do corpo em 1024² renormalizada: o detalhe fino fica sob a roupa e custa 2,8 MB em 2048². */
export function bodyNormalPng(png) {
  const image = upscale(decodePng(png), 1024, 1024)
  for (let o = 0; o < image.rgba.length; o += 4) {
    const v = [0, 1, 2].map((c) => image.rgba[o + c] / 127.5 - 1)
    const length = Math.hypot(...v) || 1
    for (let c = 0; c < 3; c++) image.rgba[o + c] = clamp255((v[c] / length + 1) * 127.5)
  }
  return encodePng(1024, 1024, image.rgba)
}
