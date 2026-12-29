import { useCallback, useEffect, useState } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { speechMuteRemainingMs, speechMuteUntilFromEvent } from '../lib/speech-mute'

export type SpeechMute = {
  muted: boolean
  remainingMs: number
  toggle: () => void
  unmute: () => void
}

/** Fonte única do silêncio de fala na HUD: evento do barramento, health no boot e contador de 1 s. */
export function useSpeechMute(): SpeechMute {
  const [untilMs, setUntilMs] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const runtime = getElectronApi()?.runtime
    // O evento é mais novo que a leitura do boot e vence a corrida.
    let changed = false
    const apply = (payload: { muted: boolean; untilMs?: number }) => {
      changed = true
      const now = Date.now()
      setNowMs(now)
      setUntilMs(speechMuteUntilFromEvent(payload, now))
    }
    const off = runtime?.onMuteSpeech?.(apply)
    runtime
      ?.getHealth?.()
      .then((health) => {
        if (changed) return
        const now = Date.now()
        setNowMs(now)
        setUntilMs(speechMuteUntilFromEvent({ muted: true, untilMs: health?.speechMutedUntilMs ?? 0 }, now))
      })
      .catch((error: unknown) => rendererLog.warn('[useSpeechMute] leitura do silêncio no boot falhou', { error }))
    return off
  }, [])

  useEffect(() => {
    if (untilMs <= 0) return
    const tick = () => {
      const now = Date.now()
      setNowMs(now)
      if (untilMs <= now) setUntilMs(0)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [untilMs])

  const setMuted = useCallback((muted: boolean) => {
    const runtime = getElectronApi()?.runtime
    if (!runtime?.setSpeechMute) return
    void runtime
      .setSpeechMute(muted)
      .then((result) => {
        if (result?.success) setUntilMs(result.muted ? (result.untilMs ?? 0) : 0)
      })
      .catch((error: unknown) => rendererLog.warn('[useSpeechMute] falha ao alternar o silêncio', { error }))
  }, [])

  const remainingMs = speechMuteRemainingMs(untilMs, nowMs)
  const muted = remainingMs > 0
  const toggle = useCallback(() => {
    const active = untilMs > Date.now()
    setMuted(!active)
  }, [setMuted, untilMs])
  const unmute = useCallback(() => setMuted(false), [setMuted])

  return { muted, remainingMs, toggle, unmute }
}
