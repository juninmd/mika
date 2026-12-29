import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { EMOTE_PAGES, type EmotePage } from '../../lib/emote-catalog'
import { type EmoteShelf, searchEmotes, shelfEmotes } from '../../lib/emote-shelf'

/** The user's own page comes first; the wheel only opens on it once something was starred. */
const MINE = 0
const PAGE_COUNT = EMOTE_PAGES.length + 1

export interface EmoteTab {
  page: number
  title: string
  group?: EmotePage['group']
}

/** What the wheel shows: the user's page, a catalogue page or the results of a search. */
export function useEmotePages({ isOpen, shelf }: { isOpen: boolean; shelf: EmoteShelf }) {
  const { t } = useI18n()
  const [page, setPage] = useState(MINE + 1)
  const [query, setQuery] = useState('')
  const results = useMemo(() => searchEmotes(query, t), [query, t])
  const hasFavorites = shelf.favorites.length > 0

  // Starring an emote must not move the page under the pointer: only opening picks one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the wheel opens, reading the shelf of that moment
  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setPage(hasFavorites ? MINE : MINE + 1)
  }, [isOpen])

  const goTo = useCallback((next: number) => {
    setQuery('')
    setPage(next)
  }, [])
  const turn = useCallback((step: number) => {
    setQuery('')
    setPage((current) => (current + step + PAGE_COUNT) % PAGE_COUNT)
  }, [])

  const tabs: EmoteTab[] = [
    { page: MINE, title: t('shell.emotes.page.mine') },
    ...EMOTE_PAGES.map(({ titleKey, group }, index) => ({ page: index + 1, title: t(titleKey), group })),
  ]
  const pageEmotes = useMemo(() => (page === MINE ? shelfEmotes(shelf) : EMOTE_PAGES[page - 1].emotes), [page, shelf])
  const isSearching = results !== null
  return {
    emotes: results ?? pageEmotes,
    title: isSearching ? t('shell.emotes.search') : tabs[page].title,
    tabs,
    inGames: !isSearching && tabs[page].group === 'games',
    page: isSearching ? null : page,
    isSearching,
    query,
    setQuery,
    goTo,
    turn,
  }
}

export type EmotePages = ReturnType<typeof useEmotePages>
