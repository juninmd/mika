import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, ring, type Sticker, shape } from './sticker-kit'

export const PLAY_STICKERS = {
  gaming: (g) => {
    mirrored((side) => dot(g, side * 27, 12, 17, FX.white, 1.3, side * -0.4))
    block(g, -38, -20, 76, 38, FX.white, 18)
    block(g, -31, -6, 18, 6, FX.ink, 2)
    block(g, -25, -12, 6, 18, FX.ink, 2)
    for (let i = 0; i < 4; i++) dot(g, 22 + [0, 7, 0, -7][i], -3 + [-7, 0, 7, 0][i], 3.4, PARTY_COLORS[i])
    block(g, -8, -13, 16, 4, FX.sky, 2)
  },
  basketball: (g) => {
    dot(g, 0, 0, 42, FX.orange)
    g.save()
    g.beginPath()
    g.arc(0, 0, 42, 0, Math.PI * 2)
    g.clip()
    block(g, -42, -1.2, 84, 2.4, FX.ink)
    block(g, -1.2, -42, 2.4, 84, FX.ink)
    mirrored((side) => ring(g, side * 50, 0, 32, 2.4, FX.ink))
    g.restore()
  },
  'yo-yo': (g) => {
    line(g, FX.white, 2, [
      [0, -50],
      [0, -10],
    ])
    dot(g, 0, 16, 30, FX.rose)
    dot(g, 0, 16, 20, FX.lemon)
    heart(g, 0, 16, 9)
  },
  'paper-plane': (g) => {
    shape(g, FX.white, [
      [46, -34],
      [-46, -4],
      [-14, 10],
    ])
    shape(g, FX.sky, [
      [46, -34],
      [-14, 10],
      [-10, 36],
    ])
    shape(g, FX.waterLight, [
      [46, -34],
      [-2, 16],
      [20, 34],
    ])
  },
  cupid: (g) => {
    g.rotate(-0.6)
    line(g, FX.gold, 5, [
      [-46, 0],
      [34, 0],
    ])
    mirrored((side) =>
      line(g, FX.white, 5, [
        [-46, side * 9],
        [-34, 0],
      ]),
    )
    heart(g, -2, 0, 21)
    shape(g, FX.gold, [
      [48, 0],
      [32, -9],
      [32, 9],
    ])
  },
  'magic-cube': (g) => {
    const colors = [FX.rose, FX.lemon, FX.waterDeep, FX.white, FX.leaf, FX.orange]
    block(g, -40, -40, 80, 80, FX.ink, 9)
    for (let i = 0; i < 9; i++)
      block(g, -35 + (i % 3) * 24, -35 + Math.floor(i / 3) * 24, 21, 21, colors[(i * 5 + 1) % 6], 4)
  },
  'pom-poms': (g) => {
    mirrored((side) => {
      for (let i = 0; i < 18; i++) {
        const turn = (i / 18) * Math.PI * 2
        const [x, y] = [side * 23 + Math.cos(turn) * 15, Math.sin(turn) * 15]
        dot(g, x, y, 10, i % 2 ? FX.pink : FX.white, 0.4, turn)
      }
      dot(g, side * 23, 0, 13, FX.rose)
    })
  },
  'gg-sign': (g) => {
    block(g, -48, -28, 96, 56, FX.pink, 8)
    block(g, -42, -22, 84, 44, FX.violetDeep, 5)
    g.fillStyle = FX.lemon
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '900 36px system-ui, sans-serif'
    g.fillText('GG!', 0, 2)
  },
} satisfies Record<string, Sticker>
