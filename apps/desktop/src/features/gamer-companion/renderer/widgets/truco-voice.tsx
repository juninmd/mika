import { useEffect, useRef } from 'react'
import { type Translate, useI18n } from '../../../../renderer/src/hooks/useI18n'
import { unwrapRpcData } from '../../../../renderer/src/lib/plugin-rpc'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import { canCallTruco, type TrucoCallLevel, type TrucoGameState } from './truco-engine'
import type { GameRpc } from './use-mini-game-lines'

const CALL_MOVES = { 1: 'truco', 2: 'seis', 3: 'nove', 4: 'doze' } as const
type CallMove = (typeof CALL_MOVES)[TrucoCallLevel]
export type VoiceMove = CallMove | 'accept' | 'fold'

const POLL_MS = 500

function callAfter(level: number): VoiceMove[] {
  return level < 4 ? [CALL_MOVES[(level + 1) as TrucoCallLevel]] : []
}

/** What the player may say right now: the same moves the table has a button for. */
export function trucoVoiceMoves(state: TrucoGameState): VoiceMove[] {
  if (state.phase === 'maoDeOnze' && state.maoDeOnzePlayer === 'user') return ['accept', 'fold']
  if (state.pendingCall?.by === 'mika') return ['accept', 'fold', ...callAfter(state.pendingCall.level)]
  return canCallTruco(state, 'user') ? callAfter(state.trucoLevel) : []
}

/** While there is a move to say, asks the backend whether the microphone heard it. */
export function useVoiceMoves(rpc: GameRpc, moves: VoiceMove[], onMove: (move: VoiceMove) => void) {
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove
  const armed = moves.join(',')
  useEffect(() => {
    if (!armed) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const reply = await rpc.call('mini-game:listen', { moves: armed.split(',') })
        const heard = unwrapRpcData<{ heard: VoiceMove | null }>(reply)?.heard
        if (active && heard) return onMoveRef.current(heard)
      } catch (err) {
        rendererLog.warn('[MiniGame] voice moves unavailable:', err)
        return
      }
      if (active) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [rpc, armed])
}

function spokenWord(move: VoiceMove, t: Translate): string {
  if (move === 'accept') return t('settings.gamerCompanion.truco.voiceAccept')
  if (move === 'fold') return t('settings.gamerCompanion.truco.voiceFold')
  if (move === 'truco') return t('settings.gamerCompanion.truco.callTruco')
  if (move === 'seis') return t('settings.gamerCompanion.truco.callSeis')
  return t(move === 'nove' ? 'settings.gamerCompanion.truco.callNove' : 'settings.gamerCompanion.truco.callDoze')
}

export function TrucoVoiceHint({ moves }: { moves: VoiceMove[] }) {
  const { t } = useI18n()
  if (moves.length === 0) return null
  const words = moves.map((move) => `“${spokenWord(move, t).toLowerCase()}”`).join(', ')
  return (
    <p className="z-10 self-center text-center text-caption font-semibold text-text-subtle">
      {t('settings.gamerCompanion.truco.voiceHint', { moves: words })}
    </p>
  )
}
