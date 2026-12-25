import { useEffect } from 'react'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import type { GameRpc } from './use-mini-game-lines'

/** The avatar puts the cards down on its own when this stops coming (see `useAvatarHeldCards`). */
const REPEAT_MS = 30_000

/** Tells the avatar how many cards Mika holds, for as long as the table is open. */
export function useHeldCards(rpc: GameRpc, count: number): void {
  useEffect(() => {
    const send = (cards: number) =>
      rpc
        .call('mini-game:hand', { count: cards })
        .catch((err) => rendererLog.warn('[MiniGame] held cards not shown:', err))
    void send(count)
    const timer = setInterval(() => void send(count), REPEAT_MS)
    return () => clearInterval(timer)
  }, [rpc, count])

  useEffect(
    () => () => {
      rpc
        .call('mini-game:hand', { count: 0 })
        .catch((err) => rendererLog.warn('[MiniGame] held cards not put down:', err))
    },
    [rpc],
  )
}
