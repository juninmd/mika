/** Throws per hand over the whole emote; whole numbers, so the pattern starts and ends in the same place. */
const TURNS = 7

/** Shared by her hands and the balls: a whole turn is one throw of each hand. */
export function juggleTurns(progress: number): number {
  return progress * TURNS
}
