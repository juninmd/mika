import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { isEditableTarget } from '../../hooks/useNeuralWheel'
import type { EmoteId } from '../../lib/emote-catalog'
import { WHEEL_SLOTS } from '../../lib/emote-shelf'
import { aimedSlice, insideWheel } from '../../lib/radial-wheel'
import type { EmotePages } from './use-emote-pages'

/** A tap shorter than this leaves the wheel open; holding longer and letting go plays the aimed slice. */
const HOLD_MS = 220
/** One notch of the mouse wheel turns one page, however many events the device fires for it. */
const PAGE_SCROLL_MS = 250

const DIGIT_KEY = /^(?:Digit|Numpad)([1-9])$/

interface EmoteWheelInput {
  isOpen: boolean
  releaseToPlay: RefObject<boolean>
  dialRef: RefObject<HTMLDivElement | null>
  dialogRef: RefObject<HTMLDivElement | null>
  searchRef: RefObject<HTMLElement | null>
  pages: EmotePages
  onClose: () => void
  onPlay: (id: EmoteId) => void
  onFavorite: (id: EmoteId) => void
}

/** Pointer, keyboard and scroll of the emote wheel: which slice is aimed and what is done with it. */
export function useEmoteWheelInput(props: EmoteWheelInput) {
  const { isOpen, releaseToPlay, dialRef, dialogRef, searchRef, pages, onClose, onPlay, onFavorite } = props
  const { emotes, turn, query, isSearching } = pages
  const [picked, setActive] = useState<number | null>(null)
  // A search always has its best match ready for Enter.
  const active = picked ?? (isSearching ? 0 : null)
  // Only the pointer arms release-to-play: opening the wheel with a tap must not fire a slice.
  const aimed = useRef<number | null>(null)
  const openedAt = useRef(0)
  const scrolledAt = useRef(0)

  const turnPage = useCallback(
    (step: number) => {
      aimed.current = null
      setActive(null)
      turn(step)
    },
    [turn],
  )

  const playSlice = useCallback(
    (index: number | null) => {
      const emote = index === null ? undefined : emotes[index]
      if (emote) onPlay(emote.id)
    },
    [emotes, onPlay],
  )

  const star = useCallback(() => {
    const emote = active === null ? undefined : emotes[active]
    if (emote) onFavorite(emote.id)
  }, [active, emotes, onFavorite])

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
      aimed.current = at ? aimedSlice(at.dx, at.dy, at.size, WHEEL_SLOTS) : null
      setActive(aimed.current)
    },
    [pointerOffset],
  )

  const click = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const at = pointerOffset(e)
      if (!at) return
      if (insideWheel(at.dx, at.dy, at.size)) playSlice(aimedSlice(at.dx, at.dy, at.size, WHEEL_SLOTS))
      else onClose()
    },
    [pointerOffset, playSlice, onClose],
  )

  const scroll = useCallback(
    (e: { deltaY: number; timeStamp: number }) => {
      if (e.deltaY === 0 || e.timeStamp - scrolledAt.current < PAGE_SCROLL_MS) return
      scrolledAt.current = e.timeStamp
      turnPage(Math.sign(e.deltaY))
    },
    [turnPage],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: each new query brings other slices
  useEffect(() => setActive(null), [query])

  useEffect(() => {
    if (!isOpen) return
    openedAt.current = performance.now()
    aimed.current = null
    setActive(null)
    dialogRef.current?.focus()
  }, [isOpen, dialogRef])

  useEffect(() => {
    if (!isOpen) return
    const focusSlice = (step: number) => {
      const from = active ?? (step > 0 ? -1 : 0)
      const next = (from + step + emotes.length) % Math.max(emotes.length, 1)
      dialRef.current?.querySelector<HTMLElement>(`[data-slice="${next}"]`)?.focus()
    }
    const search = () => searchRef.current?.querySelector('input')?.focus()
    // While typing, every other key belongs to the search field.
    const searchKeys: Record<string, () => void> = {
      Escape: onClose,
      Enter: () => playSlice(active),
      NumpadEnter: () => playSlice(active),
      ArrowDown: () => focusSlice(1),
    }
    const keys: Record<string, () => void> = {
      Escape: onClose,
      KeyF: star,
      KeyQ: () => turnPage(-1),
      KeyE: () => turnPage(1),
      ArrowRight: () => focusSlice(1),
      ArrowDown: () => focusSlice(1),
      ArrowLeft: () => focusSlice(-1),
      ArrowUp: () => focusSlice(-1),
    }
    const wheelAction = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return undefined
      // By character: the slash sits on a different key in each keyboard layout.
      if (e.key === '/') return search
      const digit = DIGIT_KEY.exec(e.code)?.[1]
      return digit ? () => playSlice(Number(digit) - 1) : keys[e.code]
    }
    const actionFor = (e: KeyboardEvent) => {
      // The search field already used this Escape to clear itself.
      if (e.isComposing || e.defaultPrevented) return undefined
      return isEditableTarget(e.target) ? searchKeys[e.code] : wheelAction(e)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const run = actionFor(e)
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
  }, [isOpen, active, emotes, dialRef, searchRef, releaseToPlay, onClose, playSlice, star, turnPage])

  return { active, star, setActive, turnPage, playSlice, aim, click, scroll }
}
