/** Every game she can step into: what she does there and what is around her. */
import type { GameAction } from '@mika/sdk/contracts'
import type { EmoteMove } from '../emotes/emote-track'
import type { ActionFx } from '../props/prop-types'
import type { GameScene } from './game-kit'
import { ADVENTURE_GAMES } from './scenes-adventure'
import { ANIME_GAMES } from './scenes-anime'
import { ARCADE_GAMES } from './scenes-arcade'
import { BATTLE_ROYALE_GAMES } from './scenes-battle-royale'
import { BUILD_GAMES } from './scenes-build'
import { COURT_GAMES } from './scenes-court'
import { COZY_GAMES } from './scenes-cozy'
import { DARK_GAMES } from './scenes-dark'
import { FANTASY_GAMES } from './scenes-fantasy'
import { FIGHTS_GAMES } from './scenes-fights'
import { HEIST_GAMES } from './scenes-heist'
import { HEROES_GAMES } from './scenes-heroes'
import { MMO_GAMES } from './scenes-mmo'
import { MOBA_GAMES } from './scenes-moba'
import { MOBILE_GAMES } from './scenes-mobile'
import { OPEN_WORLD_GAMES } from './scenes-open-world'
import { PARTY_GAMES } from './scenes-party'
import { PLATFORM_GAMES } from './scenes-platform'
import { POCKET_GAMES } from './scenes-pocket'
import { RACING_GAMES } from './scenes-racing'
import { RETRO_GAMES } from './scenes-retro'
import { RPG_GAMES } from './scenes-rpg'
import { SCI_FI_GAMES } from './scenes-sci-fi'
import { SHOOTERS_GAMES } from './scenes-shooters'
import { SIDE_SCROLL_GAMES } from './scenes-side-scroll'
import { SPORTS_GAMES } from './scenes-sports'
import { STRATEGY_GAMES } from './scenes-strategy'
import { WASTELAND_GAMES } from './scenes-wasteland'
import { WOBBLY_GAMES } from './scenes-wobbly'

const GAMES: Record<GameAction, GameScene> = {
  ...SHOOTERS_GAMES,
  ...SCI_FI_GAMES,
  ...HEIST_GAMES,
  ...BATTLE_ROYALE_GAMES,
  ...OPEN_WORLD_GAMES,
  ...WASTELAND_GAMES,
  ...ADVENTURE_GAMES,
  ...RPG_GAMES,
  ...FANTASY_GAMES,
  ...MMO_GAMES,
  ...ANIME_GAMES,
  ...MOBA_GAMES,
  ...STRATEGY_GAMES,
  ...BUILD_GAMES,
  ...COZY_GAMES,
  ...PLATFORM_GAMES,
  ...SIDE_SCROLL_GAMES,
  ...WOBBLY_GAMES,
  ...DARK_GAMES,
  ...FIGHTS_GAMES,
  ...HEROES_GAMES,
  ...SPORTS_GAMES,
  ...COURT_GAMES,
  ...RACING_GAMES,
  ...ARCADE_GAMES,
  ...POCKET_GAMES,
  ...RETRO_GAMES,
  ...PARTY_GAMES,
  ...MOBILE_GAMES,
}

const each = <T>(pick: (scene: GameScene) => T): Record<GameAction, T> =>
  Object.fromEntries(Object.entries(GAMES).map(([id, scene]) => [id, pick(scene)])) as Record<GameAction, T>

export const GAME_EMOTES: Record<GameAction, EmoteMove> = each(({ move }) => move)
export const GAME_FX: Record<GameAction, ActionFx> = each(({ fx }) => fx)
