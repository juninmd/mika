import { t } from '@mika/sdk/i18n'
import { useEffect, useRef } from 'react'
import type { AppStatus, MessageSource } from '../components/app/app-shell.types'
import { rendererLog } from '../lib/renderer-logger'
import { decideSpokenTurn } from '../lib/speech-turn'
import { decideWake } from '../lib/wake-word'
import { isFatalSpeechError, speechErrorNotice } from './shell-commands'
import { useSpeechRecognition } from './useSpeechRecognition'

type NotifyFn = (type: 'info' | 'success' | 'warning' | 'error', message: string, title?: string) => void

type SilenceCommandApi = {
  runtime: {
    checkSilenceCommand: (payload: { text: string }) => Promise<{ matched: boolean; muted?: boolean }>
    // Optional: older bridges/tests may not stub this listener.
    onForceStopTts?: (callback: (payload: { reason?: string }) => void) => () => void
  }
}

type Params = {
  eAPI: SilenceCommandApi
  voiceLang: string
  asrProvider: string
  inputDeviceId: string | undefined
  vadThreshold: number
  vadSilenceMs: number
  vadEndpointingEnabled: boolean
  wake: { enabled: boolean; word: string; windowSeconds: number }
  smartTurnEnabled: boolean
  adaptiveEndpointing: boolean
  offlineMode: boolean
  micEnabled: boolean
  inputMode: 'ptt' | 'continuous'
  setMicEnabled: (v: boolean | ((prev: boolean) => boolean)) => void
  appStatus: AppStatus
  ttsIsPlaying: boolean
  stopSpeaking: () => Promise<void>
  isSendingRef: { current: boolean }
  holdSpeech: (text: string) => void
  sendMessage: (text: string, source?: MessageSource) => Promise<void>
  addNotification: NotifyFn
}

/** Wires STT: transcript-to-turn decisions, error surfacing, and the mic-enabled start/stop lifecycle. */
export function useShellVoice({
  eAPI,
  voiceLang,
  asrProvider,
  inputDeviceId,
  vadThreshold,
  vadSilenceMs,
  vadEndpointingEnabled,
  wake,
  smartTurnEnabled,
  adaptiveEndpointing,
  offlineMode,
  micEnabled,
  inputMode,
  setMicEnabled,
  appStatus,
  ttsIsPlaying,
  stopSpeaking,
  isSendingRef,
  holdSpeech,
  sendMessage,
  addNotification,
}: Params) {
  // When the wake word last opened (or kept open) the conversation; null until she is addressed.
  const engagedAtRef = useRef<number | null>(null)
  // Talking over her is talking to her. A stop with a reason came from a button or a shortcut.
  useEffect(
    () =>
      eAPI.runtime.onForceStopTts?.(({ reason }) => {
        if (!reason) engagedAtRef.current = Date.now()
      }),
    [eAPI],
  )

  /** Text to send, or null when the wake word gate swallowed the speech (dropped, or only the name was said). */
  const applyWakeWord = (heard: string, durationMs = 0): string | null => {
    if (!wake.enabled) return heard
    const decision = decideWake({
      text: heard,
      word: wake.word,
      engagedAt: engagedAtRef.current,
      // When they started: a long sentence must not outlast the window it opened itself.
      now: Date.now() - durationMs,
      windowMs: wake.windowSeconds * 1000,
    })
    if (decision.action === 'drop') {
      rendererLog.debug('[STT] fala sem a palavra de ativação — não vira turno', { chars: heard.length })
      return null
    }
    engagedAtRef.current = Date.now()
    if (decision.action === 'wake') {
      addNotification('info', t('settings.voiceStt.wakeWord.listening', { word: wake.word }))
      return null
    }
    return decision.text
  }

  // The busy/hold turn decision, unchanged from before the silence-command fast path — extracted so
  // `onTranscript` can gate it behind `checkSilenceCommand` without nesting the whole thing.
  const handleSpokenTurn = (heard: string, meta?: { durationMs?: number }) => {
    // busy must be isSendingRef, not appStatus — a stuck status once locked the queue permanently.
    const decision = decideSpokenTurn({
      text: heard,
      durationMs: meta?.durationMs,
      busy: isSendingRef.current,
    })

    if (decision === 'too-short') {
      rendererLog.debug('[STT] fala curta demais para virar turno', { chars: heard.length })
      return
    }

    if (decision === 'implausible') {
      rendererLog.info('[STT] transcrição não cabe no áudio — alucinação do Whisper, não vira turno', {
        texto: heard,
        chars: heard.length,
        durationMs: meta?.durationMs,
      })
      return
    }

    const spoken = applyWakeWord(heard, meta?.durationMs)
    if (spoken === null) return

    window.dispatchEvent(new CustomEvent('stt-transcript', { detail: spoken }))

    if (decision === 'hold') {
      holdSpeech(spoken)
      rendererLog.info('[STT] fala guardada — respondo quando o turno atual terminar', { chars: spoken.length })
      return
    }

    const silenced = appStatus === 'speaking' || ttsIsPlaying ? stopSpeaking() : Promise.resolve()
    void silenced.then(() => sendMessage(spoken, 'voice'))
  }

  const {
    listening: vadIsSpeaking,
    supported: speechSupported,
    start: startSpeechRec,
    stop: stopSpeechRec,
    setPaused: setSpeechPaused,
  } = useSpeechRecognition({
    lang: voiceLang,
    asrProvider,
    deviceId: inputDeviceId,
    vadThreshold,
    vadSilenceMs,
    vadEndpointingEnabled,
    smartTurnEnabled,
    adaptiveEndpointing,
    offlineMode,
    livePartials: true,
    onTranscript: (text, meta) => {
      const spoken = text.trim()
      if (!spoken) return

      // Silence-by-voice (specs/08-gamer-companion.md, "Silêncio é feature"): checked BEFORE the
      // busy/hold decision, and even while a turn is in flight — "cala a boca" has to work no
      // matter what the Mika is doing, same guarantee as the Ctrl+Shift+S shortcut. A match already
      // muted/unmuted on the Rust side (same `MuteSpeech` bus event); this utterance must NEVER
      // reach `sendMessage`/the LLM.
      void eAPI.runtime
        .checkSilenceCommand({ text: spoken })
        .catch(() => ({ matched: false }) as const)
        .then((silence) => {
          if (!silence.matched) {
            handleSpokenTurn(spoken, meta)
            return
          }
          window.dispatchEvent(new CustomEvent('stt-transcript', { detail: spoken }))
          if (appStatus === 'speaking' || ttsIsPlaying) {
            void stopSpeaking()
          }
          rendererLog.info('[STT] comando de silêncio — não vira turno de chat', { muted: silence.muted })
        })
    },
    onError: (error) => {
      const message = speechErrorNotice(error)
      if (message) addNotification('error', message, t('shell.neuralWheel.notice.microphone'))

      if (isFatalSpeechError(error)) setMicEnabled(false)
    },
  })

  // Read by the effect cleanup, which runs after the render that turned the mic off: releasing push-to-talk
  // sends the sentence, while a restart caused by a settings change drops it.
  const releasedToTalkRef = useRef(false)
  releasedToTalkRef.current = inputMode === 'ptt' && !micEnabled

  // Capture reads device/language/VAD settings once, when it opens: they are trigger-only deps here, so a
  // change made in Settings (mic device, thresholds, silence) restarts the capture instead of waiting for the next mic toggle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: trigger-only deps, see above.
  useEffect(() => {
    if (!micEnabled) {
      stopSpeechRec()
      return
    }

    if (!speechSupported) {
      addNotification(
        'error',
        t(asrProvider === 'browser' ? 'shell.voice.browserSttUnavailable' : 'shell.voice.unsupported'),
        t('shell.neuralWheel.notice.microphone'),
      )
      setMicEnabled(false)
      return
    }

    startSpeechRec()
    return () => {
      stopSpeechRec({ flush: releasedToTalkRef.current })
    }
  }, [
    asrProvider,
    micEnabled,
    speechSupported,
    startSpeechRec,
    stopSpeechRec,
    addNotification,
    setMicEnabled,
    inputDeviceId,
    voiceLang,
    vadThreshold,
    vadSilenceMs,
    vadEndpointingEnabled,
    smartTurnEnabled,
    adaptiveEndpointing,
  ])

  return { vadIsSpeaking, setSpeechPaused }
}
