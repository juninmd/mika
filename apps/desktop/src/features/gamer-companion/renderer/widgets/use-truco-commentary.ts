import { toDisplayError } from '@mika/sdk-ui'
import { type Dispatch, type SetStateAction, useEffect, useState } from 'react'
import { unwrapRpcData } from '../../../../renderer/src/lib/plugin-rpc'
import { useUIStore } from '../../../../renderer/src/store/useUIStore'
import { submitMiniGameResult } from './mini-game-result'
import type { TrucoGameState, TrucoVariant } from './truco-engine'
import { readTrucoTaunts } from './truco-types'

export type TrucoRpc = { call: (method: string, args?: unknown) => Promise<unknown> }

function notifyError(err: unknown, fallback: string) {
  useUIStore.getState().addNotification('error', toDisplayError(err, fallback))
}

/** Asks the LLM for the trash talk of a match in this variant; true while it writes. */
export function useTrucoTaunts(
  rpc: TrucoRpc,
  variant: TrucoVariant,
  setState: Dispatch<SetStateAction<TrucoGameState>>,
  failedMessage: string,
): boolean {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    rpc
      .call('mini-game:truco-taunts', { variant })
      .then((result) => {
        const taunts = readTrucoTaunts(unwrapRpcData(result))
        if (!cancelled && taunts) setState((prev) => ({ ...prev, taunts, tauntsUnavailable: false }))
      })
      .catch((err) => {
        if (!cancelled) notifyError(err, failedMessage)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [rpc, variant, setState, failedMessage])
  return loading
}

/** Every finished hand goes to `mini-game:result`, so Mika comments on it out loud. */
export function useTrucoRoundReport(rpc: TrucoRpc, roundWinner: 'user' | 'mika' | undefined, failedMessage: string) {
  useEffect(() => {
    if (!roundWinner) return
    const result = roundWinner === 'user' ? 'win' : 'lose'
    void submitMiniGameResult(rpc, { game: 'truco', result }, (err) => notifyError(err, failedMessage))
  }, [rpc, roundWinner, failedMessage])
}
