import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { EMOTE_PAGES, type EmoteId } from '../../lib/emote-catalog'
import { aimedSlice, insideWheel } from '../../lib/radial-wheel'

/** A tap shorter than this leaves the wheel open; holding longer and letting go plays the aimed slice. */
const HOLD_MS = 220
/** One notch of the mouse wheel turns one page, however many events the device fires for it. */
const PAGE_SCROLL_MS = 250

interface EmoteWheelInput {
  isOpen: boolean
  releaseToPlay: RefObject<boolean>
  dialRef: RefObject<HTMLDivElement | null>
  dialogRef: RefObject<HTMLDivElement | null>
  onClose: () => void
  onPlay: (id: EmoteId) => void
}

/** Pointer, keyboard and scroll of the emote wheel: which page is up, which slice is aimed. */
export function useEmoteWheelInput({ isOpen, releaseToPlay, dialRef, dialogRef, onClose, onPlay }: EmoteWheelInput) {
  const [page, setPage] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  // Only the pointer arms release-to-play: opening the wheel with a tap must not fire a slice.
  const aimed = useRef<number | null>(null)
  const openedAt = useRef(0)
  const scrolledAt = useRef(0)
  const emotes = EMOTE_PAGES[page].emotes

  const turnPage = useCallback((step: number) => {
    aimed.current = null
    setActive(null)
    setPage((current) => (current + step + EMOTE_PAGES.length) % EMOTE_PAGES.length)
  }, [])

  const playSlice = useCallback(
    (index: number | null) => {
      const emote = index === null ? undefined : emotes[index]
      if (emote) onPlay(emote.id)
    },
    [emotes, onPlay],
  )

  const pointerOffset = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const box = dialRef.current?.getBoundingClientRect()
      if (!box) return null
      return { dx: e.clientX - box.left - box.width / 2, dy: e.clientY - box.top - box.height / 2, size: box.width }
    },
    [dialRef],
  )

  const aim = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const at = pointerOffset(e)
      aimed.current = at ? aimedSlice(at.dx, at.dy, at.size, emotes.length) : null
      setActive(aimed.current)
    },
    [pointerOffset, emotes.length],
  )

  const click = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const at = pointerOffset(e)
      if (!at) return
      if (insideWheel(at.dx, at.dy, at.size)) playSlice(aimedSlice(at.dx, at.dy, at.size, emotes.length))
      else onClose()
    },
    [pointerOffset, playSlice, emotes.length, onClose],
  )

  const scroll = useCallback(
    (e: { deltaY: number; timeStamp: number }) => {
      if (e.deltaY === 0 || e.timeStamp - scrolledAt.current < PAGE_SCROLL_MS) return
      scrolledAt.current = e.timeStamp
      turnPage(Math.sign(e.deltaY))
    },
    [turnPage],
  )

  useEffect(() => {
    if (!isOpen) return
    openedAt.current = performance.now()
    aimed.current = null
    setActive(null)
    setPage(0)
    dialogRef.current?.focus()
  }, [isOpen, dialogRef])

  useEffect(() => {
    if (!isOpen) return
    const focusSlice = (step: number) => {
      const from = active ?? (step > 0 ? -1 : 0)
      const next = (from + step + emotes.length) % emotes.length
      dialRef.current?.querySelector<HTMLElement>(`[data-slice="${next}"]`)?.focus()
    }
    const keys: Record<string, () => void> = {
      Escape: onClose,
      KeyQ: () => turnPage(-1),
      KeyE: () => turnPage(1),
      ArrowRight: () => focusSlice(1),
      ArrowDown: () => focusSlice(1),
      ArrowLeft: () => focusSlice(-1),
      ArrowUp: () => focusSlice(-1),
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]
      const run = digit ? () => playSlice(Number(digit) - 1) : keys[e.code]
      if (!run) return
      e.preventDefault()
      run()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'KeyB' || !releaseToPlay.current) return
      releaseToPlay.current = false
      if (performance.now() - openedAt.current >= HOLD_MS) playSlice(aimed.current)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [isOpen, active, emotes.length, dialRef, releaseToPlay, onClose, playSlice, turnPage])

  return { page, active, setActive, turnPage, playSlice, aim, click, scroll }
}
