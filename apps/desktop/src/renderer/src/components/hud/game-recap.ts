/** Recap of the previous session as the HUD shows it: labels stripped and places split. */
export type GameResumeRecap = { game: string; summary: string; places: string[] }

const LAST_SESSION_PREFIX = '- Last session:'
const LATEST_PLACES_PREFIX = '- Latest places:'

/**
 * `SessionMemory::resume_recap` is prompt text (`- Last session: ...\n- Latest places: a, b`).
 * Parse it into data so the localized UI owns the labels instead of leaking English prompt text.
 */
export function parseResumeRecap(raw: string | null | undefined): Omit<GameResumeRecap, 'game'> | null {
  const lines = (raw ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return null

  const first = lines[0] ?? ''
  const summary = first.startsWith(LAST_SESSION_PREFIX) ? first.slice(LAST_SESSION_PREFIX.length).trim() : first
  if (!summary) return null

  const placesLine = lines.find((line) => line.startsWith(LATEST_PLACES_PREFIX))
  const places = placesLine
    ? placesLine
        .slice(LATEST_PLACES_PREFIX.length)
        .split(',')
        .map((place) => place.trim())
        .filter(Boolean)
    : []
  return { summary, places }
}
