import { FX } from './fx-palette'

/** One small picture per game, a letter per dot (`INKS`): the wheel's icon, the 2D sticker and blocks in the 3D scene. */
export type GamePixels = readonly string[]

export const INKS: Readonly<Record<string, string>> = {
  k: FX.ink,
  w: FX.white,
  r: FX.tomato,
  R: FX.tomatoDeep,
  g: FX.leaf,
  G: FX.leafDeep,
  l: FX.huskShade,
  b: FX.waterDeep,
  B: FX.violetDeep,
  c: FX.sky,
  y: FX.gold,
  Y: FX.goldDeep,
  o: FX.orange,
  f: FX.flame,
  n: FX.wood,
  N: FX.coffee,
  s: FX.steel,
  S: FX.steelDeep,
  p: FX.pink,
  v: FX.violet,
  t: FX.dough,
  m: FX.mint,
  e: FX.cream,
  z: FX.storm,
}

export const pixelSize = (art: GamePixels): number => Math.max(art.length, ...art.map((row) => row.length))

/** Runs of the same colour, so that a row costs a few rectangles instead of one per dot. */
export function pixelRuns(art: GamePixels): { x: number; y: number; length: number; color: string }[] {
  return art.flatMap((row, y) =>
    [...row.matchAll(/([a-zA-Z])\1*/g)].map((run) => ({
      x: run.index,
      y,
      length: run[0].length,
      color: INKS[run[1]] ?? FX.ink,
    })),
  )
}

/** Centred on the origin, `size` across. */
export function paintPixels(g: CanvasRenderingContext2D, art: GamePixels, size: number): void {
  const dot = size / pixelSize(art)
  const [left, top] = [(-art[0].length * dot) / 2, (-art.length * dot) / 2]
  for (const { x, y, length, color } of pixelRuns(art)) {
    g.fillStyle = color
    // A hair wider than its cell: neighbours would show a seam otherwise.
    g.fillRect(left + x * dot, top + y * dot, length * dot + dot * 0.06, dot * 1.06)
  }
}
