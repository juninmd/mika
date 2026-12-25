/** Superfícies paramétricas do traje haikara (quimono + hakama), em espaço de bind da Mika Suave. */
import { smooth } from './haru-warp.mjs'

const TAU = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t

/** Interpola linhas `[chave, ...valores]` ordenadas pela chave, com entrada e saída suaves. */
function sectionAt(rows, key) {
  const next = rows.findIndex((row) => row[0] >= key)
  if (next === 0) return rows[0].slice(1)
  if (next === -1) return rows.at(-1).slice(1)
  const [a, b] = [rows[next - 1], rows[next]]
  return a.slice(1).map((value, i) => lerp(value, b[i + 1], (key - a[0]) / (b[0] - a[0])))
}

/** Malha de `point(u, v)`; a normal sai da própria função, então a emenda de um tubo não aparece. */
export function surface(T, point, columns, rows, { uv = (u, v) => [u, v], flip = false } = {}) {
  const [positions, normals, uvs, indices] = [[], [], [], []]
  const at = (u, v) => new T.Vector3(...point(u, v))
  const e = 1e-3
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const [u, v] = [c / columns, r / rows]
      const [lo, hi] = [Math.max(0, v - e), Math.min(1, v + e)]
      const normal = at(u + e, v)
        .sub(at(u - e, v))
        .cross(at(u, hi).sub(at(u, lo)))
        .normalize()
      if (flip) normal.negate()
      positions.push(...point(u, v))
      normals.push(...normal.toArray())
      uvs.push(...uv(u, v))
      if (r === rows || c === columns) continue
      const i = r * (columns + 1) + c
      const quad = [i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1]
      indices.push(...(flip ? quad.toReversed() : quad))
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

/** Mapa de altura frontal (z máximo por x, y) das peças vestidas: os painéis assentam sobre ele. */
export function frontField(triangles) {
  const step = 0.004
  const [x0, y0, width, height] = [-0.2, 1.0, 101, 90]
  let field = new Float32Array(width * height).fill(-0.06)
  for (const [a, b, c] of triangles) {
    const steps = 6
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const p = a.map((v, k) => v + ((b[k] - v) * i) / steps + ((c[k] - v) * j) / steps)
        const slot = Math.round((p[1] - y0) / step) * width + Math.round((p[0] - x0) / step)
        if (Math.abs(p[0]) < 0.198 && p[1] > y0 && p[1] < 1.35) field[slot] = Math.max(field[slot], p[2])
      }
    }
  }
  // Dilata antes de borrar: média pura afundaria o painel dentro do busto.
  field = blurred(blurred(dilated(field, width), width), width)
  return (x, y) => {
    const fx = Math.min(width - 1.001, Math.max(0, (x - x0) / step))
    const fy = Math.min(height - 1.001, Math.max(0, (y - y0) / step))
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const cell = (dx, dy) => field[(iy + dy) * width + ix + dx]
    return lerp(lerp(cell(0, 0), cell(1, 0), fx - ix), lerp(cell(0, 1), cell(1, 1), fx - ix), fy - iy)
  }
}

function filtered(field, width, combine) {
  return field.map((_, i) => {
    const near = []
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) near.push(field[i + dy * width + dx] ?? field[i])
    return combine(near)
  })
}
const dilated = (field, width) => filtered(field, width, (near) => Math.max(...near))
const blurred = (field, width) => filtered(field, width, (near) => near.reduce((a, b) => a + b) / near.length)

// Gola do lado esquerdo dela, da nuca ao obi: borda do pescoço e borda externa, em (x, y, z);
// sem z, o ponto repousa sobre o mapa frontal. O outro lado é o espelho.
const COLLAR_INNER = [
  [0, 1.35, -0.086],
  [0.032, 1.349, -0.07],
  [0.05, 1.343, -0.036],
  [0.045, 1.327, 0.002],
  [0.026, 1.304],
  [0.004, 1.276],
  [-0.03, 1.225],
  [-0.058, 1.178],
  [-0.08, 1.135],
]
const COLLAR_OUTER = [
  [0, 1.284, -0.11],
  [0.05, 1.29, -0.095],
  [0.078, 1.318, -0.04],
  [0.074, 1.308, 0.006],
  [0.055, 1.285],
  [0.034, 1.258],
  [-0.001, 1.207],
  [-0.03, 1.158],
  [-0.05, 1.118],
]

function collarCurve(T, points, side, front, lift) {
  return new T.CatmullRomCurve3(
    points.map(([x, y, z]) => new T.Vector3(side * x, y, (z ?? front(side * x, y)) + (z < 0 ? 0 : lift))),
  )
}

/** As camadas achatam ao entrar no obi; sem isso a gola de cima atravessa a faixa. */
const layered = (y, lift) => lift * lerp(0.2, 1, smooth(y, 1.13, 1.185))

/** Faixa da gola. `inset` sobe a peça em direção ao pescoço: é a gola branca que aparece por dentro. */
export function collar(T, front, side, { lift, inset = 0 }) {
  const inner = collarCurve(T, COLLAR_INNER, side, front, lift)
  const outer = collarCurve(T, COLLAR_OUTER, side, front, lift)
  const point = (u, v) => {
    const t = Math.min(1, Math.max(0, v))
    const peek = inset * (1 - smooth(t, 0.55, 0.75))
    const across = lerp(-peek, 1 - peek, u)
    const a = inner.getPoint(t)
    const b = outer.getPoint(t)
    const p = a.lerp(b, across)
    // Reassenta no corpo onde a faixa já desceu da base do pescoço.
    const rest = smooth(t, 0.4, 0.52)
    // Na nuca não há mapa frontal: a gola de dentro se afasta da de fora andando para o pescoço.
    const nape = inset * 0.016 * (1 - rest)
    p.x -= Math.sign(p.x) * Math.min(Math.abs(p.x), nape)
    p.z += nape * (1 - smooth(t, 0.1, 0.35))
    const bulge = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * 0.003
    return [p.x, p.y, lerp(p.z, front(p.x, p.y) + layered(p.y, lift), rest) + bulge * smooth(t, 0.2, 0.4)]
  }
  return surface(T, point, 6, 48, { flip: side > 0 })
}

/** Pano da frente: da gola até a lateral, onde encosta na malha do ombro e some por baixo dela. */
export function frontPanel(T, front, side, lift) {
  const outer = collarCurve(T, COLLAR_OUTER, side, front, 0)
  const point = (u, v) => {
    const edge = outer.getPoint(lerp(0.4, 1, v))
    // A barra lateral recolhe para dentro do obi; mais larga que ele, a ponta aparecia atrás do braço.
    const flank = lerp(0.125, 0.14, v) - 0.034 * smooth(v, 0.62, 0.85)
    const x = lerp(edge.x, side * flank, u)
    const y = lerp(edge.y, lerp(1.29, 1.092, v), u)
    return [x, y, front(x, y) + lerp(layered(y, lift), -0.004, smooth(u, 0.72, 1))]
  }
  return surface(T, point, 18, 24, { flip: side > 0, uv: (u, v) => planarUv(...point(u, v)) })
}

export const PRINT_SIZE = 0.2
export const planarUv = (x, y) => [x / PRINT_SIZE, -y / PRINT_SIZE]

// [x, topo, baixo, frente, costas]: cava ampla no ombro, estreita no braço e abre em sino no punho.
// Com o braço caído, "baixo" encosta no quadril; por isso o sino abre mais para trás.
const SLEEVE = [
  [0.13, 0.044, 0.1, 0.082, 0.057],
  [0.18, 0.058, 0.082, 0.078, 0.058],
  [0.24, 0.054, 0.058, 0.062, 0.058],
  [0.32, 0.054, 0.058, 0.06, 0.066],
  [0.4, 0.06, 0.064, 0.066, 0.084],
  [0.5, 0.074, 0.07, 0.08, 0.112],
]
const SLEEVE_AXIS = [1.274, -0.027]

/** Manga em sino entre `from` e `to`; `inset` cria o forro logo por dentro. */
export function sleeve(T, side, { from = 0.13, to = 0.5, inset = 0 }) {
  const point = (u, v) => {
    const x = lerp(from, to, v)
    const [top, bottom, ahead, behind] = sectionAt(SLEEVE, x)
    const [c, s] = [Math.cos(u * TAU), Math.sin(u * TAU)]
    // Duas pregas macias que nascem no cotovelo e abrem na barra.
    const fold = Math.sin(u * TAU * 5 + 0.6) * 0.004 * smooth(x, 0.28, 0.48)
    const y = SLEEVE_AXIS[0] + s * ((s > 0 ? top : bottom) - inset + fold)
    return [side * x, y, SLEEVE_AXIS[1] + c * ((c > 0 ? ahead : behind) - inset + fold)]
  }
  const uv = (u, v) => [lerp(from, to, v) / PRINT_SIZE, u * 2]
  return surface(T, point, 40, Math.ceil((to - from) * 64), { uv, flip: side > 0 !== inset > 0 })
}

/** Punho da roupa de baixo: fecha o braço, que a malha do corpo não tem sob a manga. */
export function underSleeve(T, side) {
  const point = (u, v) => {
    const radius = lerp(0.036, 0.0285, smooth(v, 0, 0.8))
    return [side * lerp(0.3, 0.522, v), 1.277 + Math.sin(u * TAU) * radius, -0.0265 + Math.cos(u * TAU) * radius]
  }
  return surface(T, point, 20, 8, { flip: side > 0 })
}

// [altura, lateral, frente, costas]
const WAIST = [
  [1.04, 0.121, 0.135, 0.088],
  [1.1, 0.125, 0.152, 0.089],
  [1.155, 0.134, 0.163, 0.097],
]
const HAKAMA = [
  [0.36, 0.25, 0.218, 0.218],
  [0.56, 0.236, 0.206, 0.2],
  [0.7, 0.214, 0.184, 0.17],
  [0.8, 0.196, 0.165, 0.144],
  [0.9, 0.168, 0.149, 0.112],
  [1.0, 0.134, 0.133, 0.088],
  [1.09, 0.116, 0.126, 0.08],
]
const HAKAMA_TOP = 1.09
const HAKAMA_HEM = 0.36

const ring = (angle, [side, front, back], grow = 0) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  return [c * (side + grow), s * ((s > 0 ? front : back) + grow)]
}

/** Faixa ao redor da cintura entre duas alturas, com barriga leve para o contorno ler como tecido. */
export function sash(T, bottom, top, lift) {
  const point = (u, v) => {
    const y = lerp(top, bottom, v)
    const [x, z] = ring(-u * TAU, sectionAt(WAIST, y), lift + Math.sin(Math.min(1, v) * Math.PI) * 0.003)
    return [x, y, z]
  }
  return surface(T, point, 72, 6, { flip: true, uv: (u, v) => [u * 6, v] })
}

/** Saia hakama: pregas-faca largas que nascem no obi e abrem até a barra. */
export function hakama(T) {
  const pleats = 18
  const point = (u, v) => {
    const y = lerp(HAKAMA_TOP, HAKAMA_HEM, v)
    const turn = (((u * pleats + 0.5) % 1) + 1) % 1
    // Rampa longa e retorno curto: o retorno pega sombra e desenha o vinco.
    const fold = turn < 0.84 ? turn / 0.84 : 1 - (turn - 0.84) / 0.16
    const depth = lerp(0.003, 0.02, smooth(v, 0.05, 1))
    const [x, z] = ring(-u * TAU, sectionAt(HAKAMA, y), (fold - 0.5) * depth)
    return [x, y, z]
  }
  return surface(T, point, pleats * 8, 38, { flip: true, uv: (u, v) => [u * 6, v] })
}

/** Laço de fita: cada alça é uma fita larga dobrada, beliscada no nó. */
export function ribbonLoop(T, side, { width, height, depth }) {
  const point = (u, v) => {
    const reach = Math.sin(v * Math.PI * 0.5)
    const pinch = 0.16 + 0.84 * smooth(v, 0, 0.75)
    const [c, s] = [Math.cos(u * TAU), Math.sin(u * TAU)]
    const closing = v > 0.82 ? Math.sqrt(Math.max(0, 1 - ((v - 0.82) / 0.18) ** 2)) : 1
    return [
      side * width * reach,
      s * height * pinch * lerp(0.75, 1, closing) + height * 0.25 * reach,
      c * depth * (0.35 + 0.65 * Math.sin(v * Math.PI)) * closing,
    ]
  }
  return surface(T, point, 20, 16, { flip: side > 0 })
}

/** Ponta de fita: segue `path` e termina em corte diagonal. */
export function ribbonTail(T, path, width) {
  const curve = new T.CatmullRomCurve3(path.map((point) => new T.Vector3(...point)))
  const point = (u, v) => {
    const t = Math.min(1, Math.max(0, v))
    const p = curve.getPoint(t)
    const spread = (u - 0.5) * width * lerp(0.45, 1, smooth(t, 0, 0.5))
    return [p.x + spread, p.y + (u - 0.5) * width * 0.7 * smooth(t, 0.85, 1), p.z + Math.cos(u * Math.PI * 2) * 0.0015]
  }
  return surface(T, point, 6, 14, { flip: true })
}
