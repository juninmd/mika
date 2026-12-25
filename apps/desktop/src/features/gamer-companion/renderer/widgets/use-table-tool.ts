import type { AvatarTableTool } from '@mika/sdk/contracts'
import { useCallback, useEffect } from 'react'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import type { GameRpc } from './use-mini-game-lines'

/** The avatar puts the tool away on its own when this stops coming (see `useAvatarTableTool`). */
const REPEAT_MS = 30_000

/** Keeps `held` in Mika's hand while the game is open; the returned call is one play with a tool. */
export function useTableTool(rpc: GameRpc, held: AvatarTableTool | null = null) {
  const send = useCallback(
    (tool: AvatarTableTool | null, move: boolean) => {
      rpc
        .call('mini-game:tool', { tool, move })
        .catch((err) => rendererLog.warn('[MiniGame] tool not shown in her hand:', err))
    },
    [rpc],
  )

  useEffect(() => {
    if (!held) return
    send(held, false)
    const timer = setInterval(() => send(held, false), REPEAT_MS)
    return () => {
      clearInterval(timer)
      send(null, false)
    }
  }, [send, held])

  return useCallback((tool: AvatarTableTool) => send(tool, true), [send])
}
