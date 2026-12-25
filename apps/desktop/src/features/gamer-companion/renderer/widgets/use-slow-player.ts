import { useEffect, useRef } from 'react'

/** How long Mika waits for a move before she says something. The iframe games use the same (`minigame_shell.rs`). */
export const SLOW_PLAYER_MS = 20_000

/** Calls `onSlow` once when the player lets a turn sit. `turn` identifies it; `null` while it is not theirs. */
export function useSlowPlayer(turn: object | null, onSlow: () => void): void {
  const onSlowRef = useRef(onSlow)
  onSlowRef.current = onSlow
  useEffect(() => {
    if (!turn) return
    const timer = setTimeout(() => {
      if (!document.hidden) onSlowRef.current()
    }, SLOW_PLAYER_MS)
    return () => clearTimeout(timer)
  }, [turn])
}
