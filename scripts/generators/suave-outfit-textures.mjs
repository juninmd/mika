/** Estampas do traje haikara: arte procedural chapada, que o PNG comprime a poucos KB. */
import { encodePng } from './haru-png.mjs'

const SAMPLES = 3

/** Pinta `color(x, y)` (0..1) com superamostragem, para a borda chapada não serrilhar. */
function paint(width, height, color) {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0]
      for (let s = 0; s < SAMPLES * SAMPLES; s++) {
        const sx = (x + ((s % SAMPLES) + 0.5) / SAMPLES) / width
        const sy = (y + (Math.floor(s / SAMPLES) + 0.5) / SAMPLES) / height
        color(sx, sy).forEach((v, c) => {
          sum[c] += v
        })
      }
      rgba.set([...sum.map((v) => Math.round(v / SAMPLES ** 2)), 255], (y * width + x) * 4)
    }
  }
  return encodePng(width, height, rgba)
}

/** Flor de cerejeira: cinco pétalas com o entalhe na ponta. Devolve a cor ou null fora dela. */
function blossom(dx, dy, radius, turn, petal, heart) {
  const r = Math.hypot(dx, dy) / radius
  if (r > 1) return null
  const phase = ((((Math.atan2(dy, dx) + turn) / (Math.PI * 2)) * 5) % 1) + (Math.atan2(dy, dx) + turn < 0 ? 1 : 0)
  const off = Math.abs((phase % 1) - 0.5) * 2
  if (r < 0.2) return heart
  const notch = off < 0.18 ? 0.84 + off * 0.9 : 1
  return r < Math.sqrt(Math.max(0, 1 - off ** 2.4)) * notch ? petal : null
}

const IVORY = [255, 246, 238]
const CORAL = [240, 92, 104]
const PINK = [255, 172, 178]
const BLUE = [84, 132, 232]
const GOLD = [244, 184, 78]
// [x, y, raio, giro, pétala, miolo], em fração do ladrilho que se repete.
const BLOSSOMS = [
  [0.24, 0.26, 0.17, 0.3, CORAL, GOLD],
  [0.74, 0.7, 0.155, 1.1, BLUE, IVORY],
  [0.66, 0.2, 0.1, 0.8, PINK, CORAL],
  [0.2, 0.76, 0.115, 0.1, PINK, CORAL],
  [0.46, 0.5, 0.06, 0.5, GOLD, IVORY],
  [0.95, 0.42, 0.065, 0.2, CORAL, GOLD],
  [0.48, 0.93, 0.055, 0.9, BLUE, IVORY],
]
const wrap = (d) => d - Math.round(d)

export function kimonoPrintPng() {
  return paint(512, 512, (x, y) => {
    for (const [cx, cy, radius, turn, petal, heart] of BLOSSOMS) {
      const color = blossom(wrap(x - cx), wrap(y - cy), radius, turn, petal, heart)
      if (color) return color
    }
    return IVORY
  })
}

/** Hakama vinho que clareia para a barra, com filete dourado e flores soltas perto dela. */
export function hakamaPng() {
  const [top, bottom] = [
    [122, 24, 58],
    [196, 50, 78],
  ]
  const flowers = [
    [0.2, 0.8, 0.12, 0.4],
    [0.62, 0.72, 0.085, 1],
    [0.86, 0.85, 0.07, 0.2],
  ]
  return paint(512, 1024, (x, y) => {
    if (y > 0.945 && y < 0.965) return GOLD
    for (const [cx, cy, radius, turn] of flowers) {
      // A saia tem 0,53 m de altura e cada repetição cobre ~0,23 m: corrige a proporção da flor.
      const color = blossom(wrap(x - cx), (y - cy) * 2.3, radius, turn, PINK, GOLD)
      if (color) return color
    }
    const t = Math.max(0, (y - 0.35) / 0.65) ** 1.4
    return top.map((v, c) => v + (bottom[c] - v) * t)
  })
}
