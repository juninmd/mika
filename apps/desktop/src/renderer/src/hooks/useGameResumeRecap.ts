import { useCallback, useEffect, useState } from 'react'
import { type GameResumeRecap, parseResumeRecap } from '../components/hud/game-recap'
import { getElectronApi } from '../lib/shell-api'

/**
 * Last-session recap pushed by `EventKey::GameChanged` (`previousSessionSummary`). The card lives
 * in the main window over every background mode, so the subscription must not depend on the game
 * chip being rendered; App mounts this hook for the whole shell lifetime.
 */
export function useGameResumeRecap(): { recap: GameResumeRecap | null; dismiss: () => void } {
  const [recap, setRecap] = useState<GameResumeRecap | null>(null)

  useEffect(() => {
    const runtime = getElectronApi()?.runtime
    if (!runtime?.onGameChanged) return
    const offChanged = runtime.onGameChanged((payload) => {
      const parsed = parseResumeRecap(payload.previousSessionSummary)
      setRecap(parsed ? { game: payload.game, ...parsed } : null)
    })
    const offStopped = runtime.onGameStopped?.(() => setRecap(null))
    return () => {
      offChanged()
      offStopped?.()
    }
  }, [])

  const dismiss = useCallback(() => setRecap(null), [])
  return { recap, dismiss }
}
