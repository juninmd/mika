/** The pixel icon of every game: on the wheel, on flat avatars and inside the scenes. */
import type { GameAction } from '@mika/sdk/contracts'
import type { GamePixels } from './game-pixels'
import { PIXELS_ARCADE } from './game-pixels-arcade'
import { PIXELS_FIGHTS_SPORTS } from './game-pixels-fights-sports'
import { PIXELS_ONLINE } from './game-pixels-online'
import { PIXELS_OPEN_WORLDS } from './game-pixels-open-worlds'
import { PIXELS_PLATFORMS } from './game-pixels-platforms'
import { PIXELS_SHOOTERS } from './game-pixels-shooters'

export const GAME_PIXELS: Readonly<Record<GameAction, GamePixels>> = {
  ...PIXELS_SHOOTERS,
  ...PIXELS_OPEN_WORLDS,
  ...PIXELS_ONLINE,
  ...PIXELS_PLATFORMS,
  ...PIXELS_FIGHTS_SPORTS,
  ...PIXELS_ARCADE,
}
