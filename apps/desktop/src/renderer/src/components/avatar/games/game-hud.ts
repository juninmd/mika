/** What a player sees on the edges of the screen: score, lives, bars, map. Repainted a few times a second. */
import * as THREE from 'three'
import { FX, withAlpha } from '../../../lib/fx-palette'
import { type GamePixels, paintPixels } from '../../../lib/game-pixels'
import { paint } from '../props/prop-kit'
import type { PropSpec } from '../props/prop-types'
import { CARD, cardGeometry, flat } from './game-world'

const PIXELS = 640
const FRAME_SEC = 0.1
const FONT = '900 %px ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace'

/** Everything in a 100-wide, 130-tall screen; `t` in seconds, `p` the progress of the scene. */
export class Hud {
  t = 0
  p = 0

  constructor(private readonly g: CanvasRenderingContext2D) {}

  /** 0 → 1 between two moments of the scene. */
  ramp(from: number, to: number): number {
    return Math.min(1, Math.max(0, (this.p - from) / (to - from)))
  }

  text(words: string, x: number, y: number, size: number, color: string = FX.white, align: CanvasTextAlign = 'left') {
    const { g } = this
    g.font = FONT.replace('%', String(size))
    g.textAlign = align
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.lineWidth = size * 0.28
    g.strokeStyle = FX.ink
    g.strokeText(words, x, y)
    g.fillStyle = color
    g.fillText(words, x, y)
  }

  /** Big words over her head between two moments, on a band that covers whatever else is up there. */
  banner(words: string, from: number, to: number, color: string = FX.gold): void {
    if (this.p < from || this.p > to) return
    const pop = 0.55 + 0.45 * this.ramp(from, from + 0.03)
    this.box(0, 2.5, 100, 14.5, withAlpha(FX.ink, 0.62), 0)
    this.text(words, 50, 10, Math.min(12, 90 / (words.length * 0.62)) * pop, color, 'center')
  }

  /** A box of commands, the chosen one with a hand on it. */
  menu(x: number, y: number, lines: readonly string[], chosen: number, color: string = FX.waterDeep): void {
    const [size, wide] = [5, 5 + Math.max(...lines.map((line) => line.length)) * 3.1]
    this.box(x - 0.8, y - 0.8, wide + 1.6, lines.length * 7 + 3.6, FX.white, 1.6)
    this.box(x, y, wide, lines.length * 7 + 2, color, 1.2)
    lines.forEach((line, i) => {
      this.text(line, x + 4.5, y + 4.8 + i * 7, size, i === chosen ? FX.lemon : FX.white)
      if (i === chosen) this.disc(x + 2.3, y + 4.8 + i * 7, 1.1, FX.lemon)
    })
  }

  /** Damage, points or gold: floats up from (x, y) for a second. */
  float(words: string, at: number, x: number, y: number, size = 8, color: string = FX.lemon): void {
    const age = this.t - at
    if (age > 0 && age < 1.1) this.text(words, x, y - age * 15, size, color, 'center')
  }

  /** `lit` of `of` in a row. */
  stars(x: number, y: number, lit: number, of = 5, color: string = FX.gold): void {
    for (let i = 0; i < of; i++) this.star(x + i * 5.2, y, 2.7, i < lit ? color : FX.ink)
  }

  /** Counts up (or down) to `to` between two moments. */
  count(from: number, to: number, start: number, end: number): number {
    return Math.round(from + (to - from) * this.ramp(start, end))
  }

  bar(x: number, y: number, w: number, h: number, full: number, color: string): void {
    this.box(x - 0.8, y - 0.8, w + 1.6, h + 1.6, FX.ink, 1)
    this.box(x, y, Math.max(0.01, w * Math.min(1, Math.max(0, full))), h, color, 0.6)
  }

  box(x: number, y: number, w: number, h: number, color: string, round = 1.5): void {
    this.g.fillStyle = color
    this.g.beginPath()
    this.g.roundRect(x, y, w, h, round)
    this.g.fill()
  }

  disc(x: number, y: number, radius: number, color: string): void {
    this.g.fillStyle = color
    this.g.beginPath()
    this.g.arc(x, y, radius, 0, Math.PI * 2)
    this.g.fill()
  }

  star(x: number, y: number, r: number, color: string): void {
    const { g } = this
    g.fillStyle = color
    g.strokeStyle = FX.ink
    g.lineWidth = r * 0.3
    g.lineJoin = 'round'
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const [turn, reach] = [(i / 10) * Math.PI * 2 - Math.PI / 2, i % 2 ? r * 0.45 : r]
      g.lineTo(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach)
    }
    g.closePath()
    g.stroke()
    g.fill()
  }

  /** `lit` of `of`, from `x` on. */
  hearts(x: number, y: number, lit: number, of: number, size = 6, color: string = FX.tomato): void {
    const { g } = this
    for (let i = 0; i < of; i++) {
      const [cx, s] = [x + size / 2 + i * size * 1.15, size * 0.42]
      g.fillStyle = i < lit ? color : withAlpha(FX.ink, 0.7)
      g.strokeStyle = FX.ink
      g.lineWidth = 0.9
      g.beginPath()
      g.moveTo(cx, y + s)
      g.bezierCurveTo(cx - s * 1.7, y - s * 0.2, cx - s * 0.8, y - s * 1.4, cx, y - s * 0.4)
      g.bezierCurveTo(cx + s * 0.8, y - s * 1.4, cx + s * 1.7, y - s * 0.2, cx, y + s)
      g.stroke()
      g.fill()
    }
  }

  /** Round radar with her in the middle and dots that move. */
  radar(x: number, y: number, r: number, color: string, dots: readonly string[] = [FX.tomato, FX.mint]): void {
    this.disc(x, y, r + 1, FX.ink)
    this.disc(x, y, r, color)
    const { g } = this
    g.fillStyle = withAlpha(FX.white, 0.35)
    g.fillRect(x - r * 0.9, y + r * 0.1, r * 1.8, r * 0.2)
    g.fillRect(x + r * 0.2, y - r * 0.9, r * 0.2, r * 1.8)
    dots.forEach((dot, i) => {
      const turn = i * 2.4 + this.t * 0.5
      this.disc(x + Math.cos(turn) * r * 0.62, y + Math.sin(turn) * r * 0.62, r * 0.13, dot)
    })
    this.disc(x, y, r * 0.15, FX.white)
  }

  /** Item slots along a line, one of them in hand. */
  slots(x: number, y: number, size: number, items: readonly (GamePixels | null)[], active: number): void {
    items.forEach((item, i) => {
      const left = x + i * (size + 1)
      this.box(left, y, size, size, i === active ? FX.white : withAlpha(FX.steelDeep, 0.9), 1)
      this.box(left + 0.9, y + 0.9, size - 1.8, size - 1.8, withAlpha(FX.ink, 0.75), 0.6)
      if (item) this.pixels(item, left + size / 2, y + size / 2, size * 0.7)
    })
  }

  pixels(art: GamePixels, x: number, y: number, size: number): void {
    this.g.save()
    this.g.translate(x, y)
    paintPixels(this.g, art, size)
    this.g.restore()
  }
}

export type PaintHud = (hud: Hud) => void

export function hudProp(draw: PaintHud): PropSpec {
  let next = 0
  const repaint = (texture: THREE.CanvasTexture, time: number, progress: number): void => {
    const g = (texture.image as HTMLCanvasElement).getContext('2d')
    if (!g) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, PIXELS, PIXELS)
    g.scale(PIXELS / 100, PIXELS / 130)
    const hud = new Hud(g)
    hud.t = time
    hud.p = progress
    draw(hud)
    texture.needsUpdate = true
  }
  return {
    build: () => {
      next = 0
      const card = new THREE.Mesh(
        cardGeometry(),
        flat(
          paint(PIXELS, () => {}),
          '#ffffff',
          true,
        ),
      )
      card.material.depthWrite = false
      return card
    },
    anchor: 'floor',
    hold: 'upright',
    offset: [0, CARD.y, CARD.z + 0.05],
    from: 0.05,
    to: 0.95,
    animate: (root, { time, progress }) => {
      const { map } = (root as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material
      if (!map || time < next) return
      next = time + FRAME_SEC
      repaint(map as THREE.CanvasTexture, time, progress)
    },
  }
}
