import { GAME_ACTIONS, type GameAction } from '@mika/sdk/contracts'
import { GAME_PIXELS } from '../../../lib/game-icons'
import { paintPixels } from '../../../lib/game-pixels'
import type { StickerEmote } from '../../../lib/screen-burst'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, easeOut, slam } from './burst-kit'
import { BRAZIL_STICKERS } from './sticker-brazil'
import { CHORE_STICKERS } from './sticker-daily-chores'
import { COSY_STICKERS } from './sticker-daily-cosy'
import { ERRAND_STICKERS } from './sticker-daily-errands'
import { MORNING_STICKERS } from './sticker-daily-morning'
import { ROUTINE_STICKERS } from './sticker-daily-routine'
import { WEATHER_STICKERS } from './sticker-daily-weather'
import { FESTIVE_STICKERS } from './sticker-festive'
import type { Sticker } from './sticker-kit'
import { PLAY_STICKERS } from './sticker-play'
import { SNACK_STICKERS } from './sticker-snacks'
import { STAGE_STICKERS } from './sticker-stage'

const GAME_STICKERS = Object.fromEntries(
  GAME_ACTIONS.map((game): [GameAction, Sticker] => [game, (g) => paintPixels(g, GAME_PIXELS[game], 90)]),
) as Record<GameAction, Sticker>

const STICKERS: Record<StickerEmote, Sticker> = {
  ...SNACK_STICKERS,
  ...PLAY_STICKERS,
  ...STAGE_STICKERS,
  ...FESTIVE_STICKERS,
  ...BRAZIL_STICKERS,
  ...MORNING_STICKERS,
  ...CHORE_STICKERS,
  ...ERRAND_STICKERS,
  ...COSY_STICKERS,
  ...WEATHER_STICKERS,
  ...ROUTINE_STICKERS,
  ...GAME_STICKERS,
}
const SECONDS = 2.8
const SMALL = 5

/** The object of the emote for avatars that are a flat picture: one pops up in front of her, small ones drift off. */
export function createSticker(emote: StickerEmote, { unit }: BurstOrigin): Burst {
  const paint = STICKERS[emote]
  const small = Array.from({ length: SMALL }, (_, i) => ({
    side: i % 2 ? 1 : -1,
    reach: rand(0.28, 0.46),
    rise: rand(0.2, 0.55),
    waits: 0.15 + i * 0.14,
    size: rand(0.08, 0.13),
    tilt: rand(-0.5, 0.5),
  }))
  let age = 0
  const stamp = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number, alpha: number) => {
    if (alpha <= 0 || size <= 0) return
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, y)
    ctx.rotate(turn)
    ctx.scale((size * unit) / 100, (size * unit) / 100)
    paint(ctx)
    ctx.restore()
  }
  return {
    step(ctx, dt, width, height) {
      age += dt
      const fade = clamp01((SECONDS - age) * 3)
      const [x, y] = [width / 2, height * 0.74]
      for (const { side, reach, rise, waits, size, tilt } of small) {
        const t = clamp01((age - waits) / 2)
        const out = easeOut(t)
        stamp(ctx, x + side * reach * unit * out, y - rise * unit * out, size * out, tilt + side * t, fade * (1 - t))
      }
      stamp(ctx, x, y + Math.sin(age * 4) * unit * 0.012, 0.34 * slam(age / 0.32), Math.sin(age * 5) * 0.09, fade)
      return age < SECONDS
    },
  }
}
