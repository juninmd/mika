import type { TranslationDict } from '@mika/sdk/i18n'
import { EMOTE_PAGES, type Emote, type EmoteId, emoteLabel } from './emote-catalog'
import { foldText } from './fold-text'

/** Slices on a page: one for each number key. */
export const WHEEL_SLOTS = 8

/** What the user keeps at hand: emotes they starred and the ones they played last. */
export interface EmoteShelf {
  favorites: readonly EmoteId[]
  recents: readonly EmoteId[]
}

export const EMPTY_SHELF: EmoteShelf = { favorites: [], recents: [] }

const ALL_EMOTES: readonly Emote[] = EMOTE_PAGES.flatMap((page) => page.emotes)
const BY_ID = new Map<unknown, Emote>(ALL_EMOTES.map((emote) => [emote.id, emote]))

const unique = <T>(values: readonly T[]) => [...new Set(values)]

function knownIds(value: unknown): EmoteId[] {
  if (!Array.isArray(value)) return []
  const known = value.flatMap((id) => BY_ID.get(id)?.id ?? [])
  return unique(known).slice(0, WHEEL_SLOTS)
}

export function parseShelf(raw: string | null): EmoteShelf {
  if (!raw) return EMPTY_SHELF
  try {
    const saved: unknown = JSON.parse(raw)
    if (typeof saved !== 'object' || saved === null) return EMPTY_SHELF
    const { favorites, recents } = saved as Record<string, unknown>
    return { favorites: knownIds(favorites), recents: knownIds(recents) }
  } catch {
    // Hand-edited or half-written storage: an empty shelf is the only sane reading.
    return EMPTY_SHELF
  }
}

/** `null` when the page is full: dropping an older favourite would lose a choice the user made. */
export function toggleFavorite(shelf: EmoteShelf, id: EmoteId): EmoteShelf | null {
  if (shelf.favorites.includes(id)) return { ...shelf, favorites: shelf.favorites.filter((other) => other !== id) }
  return shelf.favorites.length < WHEEL_SLOTS ? { ...shelf, favorites: [...shelf.favorites, id] } : null
}

export function pushRecent(shelf: EmoteShelf, id: EmoteId): EmoteShelf {
  return { ...shelf, recents: unique([id, ...shelf.recents]).slice(0, WHEEL_SLOTS) }
}

export function shelfEmotes({ favorites, recents }: EmoteShelf): Emote[] {
  return unique([...favorites, ...recents])
    .slice(0, WHEEL_SLOTS)
    .flatMap((id) => BY_ID.get(id) ?? [])
}

/** Best matches first: name starts with the text, name contains it, then its page's name. `null` without a query. */
export function searchEmotes(query: string, t: (key: keyof TranslationDict) => string): Emote[] | null {
  const wanted = foldText(query.trim())
  if (!wanted) return null
  const named = (test: (name: string) => boolean) => ALL_EMOTES.filter((emote) => test(foldText(emoteLabel(emote, t))))
  const inPage = EMOTE_PAGES.filter((page) => foldText(t(page.titleKey)).startsWith(wanted)).flatMap(
    (page) => page.emotes,
  )
  return unique([
    ...named((name) => name.startsWith(wanted)),
    ...named((name) => name.includes(wanted)),
    ...inPage,
  ]).slice(0, WHEEL_SLOTS)
}
