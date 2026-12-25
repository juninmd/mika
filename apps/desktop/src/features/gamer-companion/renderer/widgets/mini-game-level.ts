import { readLocalStorage, writeLocalStorage } from '../../../../renderer/src/lib/safe-local-storage'
import type { MiniGameId } from './mini-game-lines'

/** How hard Mika plays. The choice is one for every game and stays for the next match. */
export const MINI_GAME_LEVELS = ['easy', 'normal', 'hard'] as const
export type MiniGameLevel = (typeof MINI_GAME_LEVELS)[number]

const STORAGE_KEY = 'mika.miniGames.level'

export function readMiniGameLevel(): MiniGameLevel {
  const stored = readLocalStorage(STORAGE_KEY)
  return MINI_GAME_LEVELS.find((level) => level === stored) ?? 'normal'
}

export function storeMiniGameLevel(level: MiniGameLevel): void {
  writeLocalStorage(STORAGE_KEY, level)
}

/** Rock-paper-scissors is pure luck: there is nothing to play better or worse. */
export function hasLevels(game: MiniGameId): boolean {
  return game !== 'jokenpo'
}
