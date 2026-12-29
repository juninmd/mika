/** Beside the 3D scene of each game: her face, and what reaches the viewer's screen. */
import { GAME_ACTIONS, type GameAction } from '@mika/sdk/contracts'
import type { BurstCue } from './emote-bursts'

/** Eyes on the enemy: everything else she plays with a smile. */
const FIERCE: readonly GameAction[] = ['game-counter-strike', 'game-call-of-duty', 'game-crossfire', 'game-doom']
const SCARED: readonly GameAction[] = ['game-phasmophobia']

const faceOf = (game: GameAction): string =>
  FIERCE.includes(game) ? 'angry' : SCARED.includes(game) ? 'surprised' : 'happy'

export const GAME_FACES: Readonly<Record<string, string>> = Object.fromEntries(
  GAME_ACTIONS.map((game) => [game, faceOf(game)]),
)

/** Only where the scene throws something at the viewer: a hit on every game would wear thin. */
export const GAME_BURSTS: Partial<Record<GameAction, readonly BurstCue[]>> = {
  'game-call-of-duty': [{ at: 0.49, id: 'fire' }],
  'game-gta-san-andreas': [{ at: 0.65, id: 'coins' }],
  'game-gta-v': [{ at: 0.13, id: 'flash' }],
  'game-pokemon': [{ at: 0.26, id: 'sparkle' }],
  'game-bomberman': [{ at: 0.52, id: 'fire' }],
  'game-street-fighter': [{ at: 0.42, id: 'energy' }],
  'game-dragon-ball': [{ at: 0.56, id: 'energy' }],
  'game-battlefield': [{ at: 0.56, id: 'fire' }],
  'game-god-of-war': [{ at: 0.66, id: 'slash' }],
  'game-the-legend-of-zelda': [{ at: 0.45, id: 'slash' }],
  'game-final-fantasy-vii': [{ at: 0.48, id: 'slash' }],
  'game-elden-ring': [{ at: 0.57, id: 'slash' }],
  'game-solitaire': [{ at: 0.63, id: 'cards' }],
  'game-phasmophobia': [{ at: 0.51, id: 'boo' }],
  'game-donkey-kong': [{ at: 0.59, id: 'glass' }],
  'game-angry-birds': [{ at: 0.38, id: 'glass' }],
  'game-ea-sports-fc': [{ at: 0.63, id: 'confetti' }],
  'game-pes': [{ at: 0.78, id: 'streamers' }],
  'game-fall-guys': [{ at: 0.66, id: 'confetti' }],
  'game-mortal-kombat': [{ at: 0.54, id: 'snowfall' }],
  'game-genshin-impact': [{ at: 0.35, id: 'water' }],
  'game-candy-crush': [{ at: 0.63, id: 'sparkle' }],
  'game-marvel-rivals': [{ at: 0.28, id: 'lightning' }],
  'game-super-mario': [{ at: 0.71, id: 'coins' }],
  'game-league-of-legends': [{ at: 0.48, id: 'energy' }],
  'game-fortnite': [{ at: 0.76, id: 'confetti' }],
}

/** Avatars that are a flat picture show the game's own pixel art. */
export const GAME_FLAT_SCENES: Readonly<Record<string, readonly BurstCue[]>> = Object.fromEntries(
  GAME_ACTIONS.map((game) => [game, [{ at: 0.05, id: `sticker:${game}` }]]),
)
