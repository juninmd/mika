/** What the laptop shows her: an editor with coloured lines scrolling by. Drawn only while the desk is on screen. */
import * as THREE from 'three'

const REDRAW_SEC = 1 / 8
const WIDTH = 256
const HEIGHT = 160
const ROW = 14
const CODE_COLORS = ['#64d2ff', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#cbd5e1']

function drawRow(ctx: CanvasRenderingContext2D, line: number, y: number): void {
  let x = 14 + ((line * 3) % 4) * 14
  for (let part = 0; part < 2 + (line % 3) && x < WIDTH - 18; part++) {
    const width = 24 + ((line * 17 + part * 29) % 5) * 14
    ctx.fillStyle = CODE_COLORS[(line + part) % CODE_COLORS.length]
    ctx.fillRect(x, y, Math.min(width, WIDTH - x - 12), 7)
    x += width + 8
  }
}

function drawEditor(ctx: CanvasRenderingContext2D, elapsed: number): void {
  ctx.fillStyle = '#0d1321'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.fillStyle = '#192238'
  ctx.fillRect(0, 0, WIDTH, 24)
  const scroll = Math.floor(elapsed * 2.2)
  const rows = Math.floor((HEIGHT - 44) / ROW)
  for (let row = 0; row < rows; row++) drawRow(ctx, row + scroll, 32 + row * ROW)
  if (Math.floor(elapsed * 2.5) % 2 > 0) return
  ctx.fillStyle = '#64d2ff'
  ctx.fillRect(14 + ((scroll * 7) % 80), 32 + (rows - 1) * ROW, 6, 10)
}

export class VrmCodeScreen {
  private ctx?: CanvasRenderingContext2D
  private texture?: THREE.CanvasTexture
  private drawnAt = Number.NEGATIVE_INFINITY

  constructor(private readonly material: THREE.MeshBasicMaterial) {}

  update(elapsed: number): void {
    if (elapsed - this.drawnAt < REDRAW_SEC) return
    this.drawnAt = elapsed
    this.open()
    if (!this.ctx || !this.texture) return
    drawEditor(this.ctx, elapsed)
    this.texture.needsUpdate = true
  }

  /** On first use only: tests build the avatar in Node, where there is no canvas. */
  private open(): void {
    if (this.texture || typeof document === 'undefined') return
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    this.ctx = canvas.getContext('2d') ?? undefined
    if (!this.ctx) return
    this.texture = new THREE.CanvasTexture(canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.material.map = this.texture
    this.material.color.set('#ffffff')
    this.material.needsUpdate = true
  }

  dispose(): void {
    this.texture?.dispose()
  }
}
