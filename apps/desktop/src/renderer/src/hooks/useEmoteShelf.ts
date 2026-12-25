import { useCallback, useState } from 'react'
import type { EmoteId } from '../lib/emote-catalog'
import { type EmoteShelf, parseShelf, pushRecent, toggleFavorite } from '../lib/emote-shelf'
import { readLocalStorage, writeLocalStorage } from '../lib/safe-local-storage'

const STORAGE_KEY = 'mika.emote-shelf'

/** Favourite and recent emotes, kept on this computer between sessions. */
export function useEmoteShelf() {
  const [shelf, setShelf] = useState<EmoteShelf>(() => parseShelf(readLocalStorage(STORAGE_KEY)))
  const [isFull, setIsFull] = useState(false)

  const store = useCallback((next: EmoteShelf) => {
    setShelf(next)
    writeLocalStorage(STORAGE_KEY, JSON.stringify(next))
  }, [])

  const toggle = useCallback(
    (id: EmoteId) => {
      const next = toggleFavorite(shelf, id)
      setIsFull(next === null)
      if (next) store(next)
    },
    [shelf, store],
  )
  const remember = useCallback((id: EmoteId) => store(pushRecent(shelf, id)), [shelf, store])

  return { shelf, isFull, toggle, remember }
}
