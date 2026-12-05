/** A card stays this long after it arrived (paused while the pointer rests on the dock). */
export const CARD_MS = 20_000

/** Keeps the cards still inside their window; each card ages from its own arrival, not from the last change. */
export function pruneExpiredCards<T extends { arrivedAt: number }>(cards: T[], now: number): T[] {
  const alive = cards.filter((card) => now - card.arrivedAt < CARD_MS)
  return alive.length === cards.length ? cards : alive
}
