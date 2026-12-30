export type G = CanvasRenderingContext2D
/** `h`: how high it stands, `y`: where its foot is; both in pixels. `s`: width of the strip. */
export type Paint = (g: G, s: number, y: number, h: number, color: string) => void

/** The same number for the same place, every time. */
export const noise = (n: number): number => Math.abs((Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1)
export const shade = (g: G, alpha: number, draw: () => void): void => {
  g.save()
  g.globalAlpha = alpha
  draw()
  g.restore()
}
export const rect = (g: G, x: number, y: number, w: number, h: number, color?: string): void => {
  if (color) g.fillStyle = color
  g.fillRect(x, y, w, h)
}
export const poly = (g: G, points: readonly (readonly [number, number])[]): void => {
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fill()
}
export const disc = (g: G, x: number, y: number, r: number): void => {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fill()
}
/** `n` things side by side, evenly spread so that the strip closes on itself. */
export const row = (n: number, s: number, each: (x: number, wide: number, i: number) => void): void => {
  for (let i = 0; i < n; i++) each((i * s) / n, s / n, i)
}
export const wave = (g: G, s: number, y: number, h: number, bumps: number, sharp: boolean): void => {
  g.beginPath()
  g.moveTo(0, y)
  for (let x = 0; x <= s; x += 4) {
    const t = (x / s) * Math.PI * 2
    const up = sharp
      ? Math.abs(((x / s) * bumps * 2 + 0.5) % 2) / 1 - 1
      : Math.sin(t * bumps) * 0.6 + Math.sin(t * (bumps + 2) + 1) * 0.4
    g.lineTo(x, y - h * (0.62 + 0.38 * (sharp ? 1 - 2 * Math.abs(up) : up)))
  }
  g.lineTo(s, y)
  g.fill()
}

export const windows = (g: G, x: number, top: number, w: number, bottom: number, seed: number, color: string): void => {
  for (let c = 0; c < 3; c++)
    for (let y = top + 10; y < bottom - 12; y += 20)
      if (noise(seed + c * 7 + y) > 0.45) rect(g, x + w * (0.16 + c * 0.27), y, w * 0.14, 9, color)
}
