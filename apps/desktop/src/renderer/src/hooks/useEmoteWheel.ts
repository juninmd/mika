import { useCallback, useEffect, useRef, useState } from 'react'
import type { AvatarActionRequest } from '../components/avatar/avatar-canvas.types'
import type { EmoteId } from '../lib/emote-catalog'
import { isEditableTarget } from './useNeuralWheel'

/** The key Fortnite opens its emote wheel with. */
const EMOTE_KEY = 'KeyB'

const isPlainEmoteKey = (e: KeyboardEvent) =>
  e.code === EMOTE_KEY && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey

/** Emote wheel state: open/closed, and the emote the avatar should play next. */
export function useEmoteWheel({ enabled }: { enabled: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  const [request, perform] = useState<AvatarActionRequest | null>(null)
  // Opened by holding B: releasing the key over a slice plays it. Any other way in waits for a click.
  const heldKey = useRef(false)

  const open = useCallback(() => {
    heldKey.current = false
    setIsOpen(true)
  }, [])
  const close = useCallback(() => setIsOpen(false), [])
  const play = useCallback((name: EmoteId) => {
    perform({ name })
    setIsOpen(false)
  }, [])

  useEffect(() => {
    if (!enabled) {
      setIsOpen(false)
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlainEmoteKey(e) || isEditableTarget(e.target)) return
      e.preventDefault()
      heldKey.current = !isOpen
      setIsOpen(!isOpen)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', close)
    }
  }, [enabled, isOpen, close])

  return { isOpen, request, heldKey, open, close, play, perform }
}
