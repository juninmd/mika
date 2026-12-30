import { GAME_ACTIONS } from '@mika/sdk/contracts'
import { type ScreenBurstId, STICKER_EMOTES, type StickerEmote } from '../../../lib/screen-burst'
import { createCount, createHeadline, createYear } from './burst-count'
import { createDrift } from './burst-drift'
import { createDieRoll, createGhost, createStreamers } from './burst-festive'
import { createFinale } from './burst-finale'
import { createFireworks } from './burst-fireworks'
import { createGlass } from './burst-glass'
import { createKiss } from './burst-kiss'
import type { Burst, BurstOrigin } from './burst-kit'
import { createEnergy, createFire, createLightning } from './burst-light'
import { createShower } from './burst-shower'
import { createSplatter } from './burst-splatter'
import { createSticker } from './burst-sticker'
import { createFlash, createSlash } from './burst-strike'
import { createFizz, createJuggle, createRain, createToast } from './burst-tricks'

type Create = (origin: BurstOrigin) => Burst

const stickers = Object.fromEntries(
  [...STICKER_EMOTES, ...GAME_ACTIONS].map((emote) => [
    `sticker:${emote}`,
    (origin: BurstOrigin) => createSticker(emote, origin),
  ]),
) as Record<`sticker:${StickerEmote}`, Create>

const BURSTS: Record<ScreenBurstId, Create> = {
  ...stickers,
  tomato: (origin) => createSplatter('tomato', origin),
  cream: (origin) => createSplatter('cream', origin),
  snow: (origin) => createSplatter('snow', origin),
  water: (origin) => createSplatter('water', origin),
  paint: (origin) => createSplatter('paint', origin),
  glass: createGlass,
  energy: createEnergy,
  fire: createFire,
  lightning: createLightning,
  kiss: createKiss,
  cards: (origin) => createShower('cards', origin),
  confetti: (origin) => createShower('confetti', origin),
  hearts: (origin) => createShower('hearts', origin),
  sparkle: (origin) => createShower('sparkle', origin),
  petals: (origin) => createShower('petals', origin),
  coins: (origin) => createShower('coins', origin),
  popcorn: (origin) => createShower('popcorn', origin),
  seeds: (origin) => createShower('seeds', origin),
  flash: createFlash,
  slash: createSlash,
  gifts: (origin) => createShower('gifts', origin),
  snowfall: (origin) => createDrift('snowfall', origin),
  fireworks: createFireworks,
  streamers: createStreamers,
  eggs: (origin) => createShower('eggs', origin),
  bats: (origin) => createShower('bats', origin),
  boo: createGhost,
  'die-roll': createDieRoll,
  count: createCount,
  year: createYear,
  headline: createHeadline,
  finale: createFinale,
  embers: (origin) => createShower('embers', origin),
  bubbles: (origin) => createDrift('bubbles', origin),
  balloons: (origin) => createDrift('balloons', origin),
  rain: createRain,
  notes: (origin) => createDrift('notes', origin),
  'level-up': (origin) => createDrift('level-up', origin),
  juggle: createJuggle,
  toast: createToast,
  fizz: createFizz,
}

export function createBurst(id: ScreenBurstId, origin: BurstOrigin): Burst {
  return BURSTS[id](origin)
}
