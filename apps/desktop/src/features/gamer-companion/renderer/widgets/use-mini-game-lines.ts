import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { unwrapRpcData } from '../../../../renderer/src/lib/plugin-rpc'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import { useUIStore } from '../../../../renderer/src/store/useUIStore'
import { LineDeck, type MiniGameId, type MiniGameScore, readMiniGameLines } from './mini-game-lines'

export type GameRpc = { call: (method: string, args?: unknown) => Promise<unknown> }

/** `aloud: false` only shows the line: the backend comments that moment out loud on its own. */
export type Reaction = { beat: string; score: MiniGameScore; aloud?: boolean; shout?: { fallback: string } }

type LinesStatus = 'loading' | 'ready' | 'unavailable'

export function notifyGameError(err: unknown, fallback: string) {
  useUIStore.getState().addNotification('error', toDisplayError(err, fallback))
}

type LinesRequest = { game: MiniGameId; variant: string; score: MiniGameScore }

/** `null` when the model has nothing to offer; the error itself when the call failed. */
async function dealLines(rpc: GameRpc, request: LinesRequest): Promise<LineDeck | Error | null> {
  try {
    const lines = readMiniGameLines(unwrapRpcData(await rpc.call('mini-game:lines', request)))
    return lines && new LineDeck(lines)
  } catch (err) {
    rendererLog.warn('[MiniGame] lines not generated:', err)
    return err instanceof Error ? err : new Error(String(err))
  }
}

/**
 * Mika's side of the conversation during a match: a batch of LLM lines up front, one per beat as it
 * happens, and a fresh batch once a beat ran out of new things to say.
 */
export function useMiniGameLines(rpc: GameRpc, game: MiniGameId, variant: string, failedMessage: string) {
  const [status, setStatus] = useState<LinesStatus>('loading')
  const [line, setLine] = useState<string>()
  const deckRef = useRef<LineDeck | null>(null)
  const matchRef = useRef(0)
  const fetchingRef = useRef(false)

  const fetchLines = useCallback(
    async (score: MiniGameScore) => {
      if (fetchingRef.current) return
      const match = matchRef.current
      fetchingRef.current = true
      const deck = await dealLines(rpc, { game, variant, score })
      if (match !== matchRef.current) return
      fetchingRef.current = false
      if (deck instanceof LineDeck) deckRef.current = deck
      setStatus(deckRef.current ? 'ready' : 'unavailable')
      // With a previous batch at hand the match goes on: nothing to tell the player.
      if (deck instanceof Error && !deckRef.current) notifyGameError(deck, failedMessage)
    },
    [rpc, game, variant, failedMessage],
  )

  useEffect(() => {
    matchRef.current += 1
    deckRef.current = null
    fetchingRef.current = false
    setStatus('loading')
    setLine(undefined)
    void fetchLines({ user: 0, mika: 0 })
    return () => {
      matchRef.current += 1
    }
  }, [fetchLines])

  /** Returns whether Mika had something to say about the beat. */
  const react = useCallback(
    ({ beat, score, aloud = true, shout }: Reaction): boolean => {
      // Her body reacts to every beat, also to the ones she has no line for or no turn to say it.
      rpc.call('mini-game:react', { beat }).catch((err) => rendererLog.warn('[MiniGame] body did not react:', err))
      const drawn = deckRef.current?.draw(beat)
      if (drawn?.isLast) void fetchLines(score)
      const text = drawn?.line ?? shout?.fallback
      if (!text) return false
      setLine(text)
      if (aloud) {
        rpc
          .call('mini-game:say', { text, shout: Boolean(shout) })
          .catch((err) => rendererLog.warn('[MiniGame] line not spoken:', err))
      }
      return true
    },
    [rpc, fetchLines],
  )

  const clear = useCallback(() => setLine(undefined), [])
  return { status, line, react, clear }
}
