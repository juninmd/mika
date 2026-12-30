import { Brain, Ear, Eye, type LucideIcon, MessageCircle, Pause, Save, ScanText } from 'lucide-react'
import { memo, useCallback, useEffect, useState } from 'react'
import { useActivity } from '../hooks/useActivity'
import type { Translate } from '../hooks/useI18n'
import { useI18n } from '../hooks/useI18n'
import { useTimeoutRef } from '../hooks/useTransientFlag'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { formatSpeechMuteCountdown } from '../lib/speech-mute'
import { SenseDot, type SenseStatus } from './SenseDot'

type SensesState = {
  vision: SenseStatus
  visionApp: string
  visionLastAt: number | null
  listen: SenseStatus
  speak: SenseStatus
  brain: SenseStatus
  brainTool: string | null
  memory: SenseStatus
}

const FADE_MS = 4000

function listenStatus(micEnabled: boolean, vadIsSpeaking: boolean): SenseStatus {
  return !micEnabled ? 'off' : vadIsSpeaking ? 'active' : 'idle'
}

function speakStatus(speechMuted: boolean, ttsIsPlaying: boolean, voiceState: string): SenseStatus {
  if (speechMuted) return 'off'
  return ttsIsPlaying || voiceState === 'speaking' ? 'active' : 'idle'
}

function brainStatus(appStatus: string, voiceState: string): SenseStatus {
  return appStatus === 'thinking' || voiceState === 'thinking' ? 'active' : 'idle'
}

function senseStatusWords(
  t: Translate,
  senses: SensesState,
  visionEnabled: boolean,
  memoryEnabled: boolean,
  speechMutedRemainingMs: number,
  sensesPaused: boolean,
) {
  if (sensesPaused) {
    const paused = t('shell.senses.pausedStatus')
    return { vision: paused, listen: paused, speak: paused, brain: paused, memory: paused }
  }
  return {
    vision: visionEnabled
      ? t(senses.vision === 'active' ? 'shell.senses.vision.active' : 'shell.senses.vision.idle')
      : t('shell.senses.vision.off'),
    listen: t(
      senses.listen === 'active'
        ? 'shell.senses.listen.active'
        : senses.listen === 'idle'
          ? 'shell.senses.listen.idle'
          : 'shell.senses.listen.off',
    ),
    speak:
      speechMutedRemainingMs > 0
        ? `${t('shell.senses.speak.muted')} · ${formatSpeechMuteCountdown(speechMutedRemainingMs)}`
        : t(senses.speak === 'active' ? 'shell.senses.speak.active' : 'shell.senses.speak.idle'),
    brain: t(senses.brain === 'active' ? 'shell.senses.brain.active' : 'shell.senses.brain.idle'),
    memory: t(memoryEnabled ? 'shell.senses.memory.active' : 'shell.senses.memory.off'),
  }
}

function buildSenseLabels(
  t: Translate,
  senses: SensesState,
  visionEnabled: boolean,
  memoryEnabled: boolean,
  speechMutedRemainingMs: number,
  sensesPaused: boolean,
) {
  const words = senseStatusWords(t, senses, visionEnabled, memoryEnabled, speechMutedRemainingMs, sensesPaused)
  return {
    vision: t('shell.senses.vision.label').replace('{{status}}', words.vision),
    listen: t('shell.senses.listen.label').replace('{{status}}', words.listen),
    speak: t('shell.senses.speak.label').replace('{{status}}', words.speak),
    brain: t('shell.senses.brain.label').replace('{{status}}', words.brain),
    memory: t('shell.senses.memory.label').replace('{{status}}', words.memory),
  }
}

/** O que o tooltip do olho mostra: a região sendo lida, ou o app observado e há quanto tempo. */
function buildVisionDetail(input: {
  visionEnabled: boolean
  isReadingText: boolean
  ocrRegion?: string
  app: string
  ago?: string
}): string | undefined {
  if (!input.visionEnabled) return undefined
  if (input.isReadingText) return input.ocrRegion
  if (!input.app) return input.ago
  return input.ago ? `${input.app} · ${input.ago}` : input.app
}

type Props = {
  micEnabled: boolean
  vadIsSpeaking: boolean
  ttsIsPlaying: boolean
  visionEnabled: boolean
  memoryEnabled: boolean
  appStatus: string
  activeTool: { name: string } | null
  speechMutedRemainingMs: number
  onUnmuteSpeech: () => void
  onScreenAsk: () => void
}

/**
 * "Pausar mic e tela" da bandeja vive no Rust (`privacy/senses.rs`): o áudio e a captura são
 * descartados lá, e este evento é o único jeito de o HUD saber — sem ele o monitor seguia "ouvindo".
 */
function useSensesPauseControl(): { sensesPaused: boolean; toggleSenses: () => Promise<void> } {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const runtime = getElectronApi()?.runtime
    // A troca que chega pelo evento é mais nova que a leitura do boot: ela vence a corrida.
    let changed = false
    const off = runtime?.onSensesPaused?.((payload) => {
      changed = true
      setPaused(payload.paused === true)
    })
    runtime
      ?.getHealth?.()
      .then((health) => {
        if (!changed) setPaused(health?.sensesPaused === true)
      })
      .catch((error: unknown) => rendererLog.warn('[SensesMonitor] leitura da pausa no boot falhou', { error }))
    return off
  }, [])
  const toggleSenses = useCallback(async () => {
    const shell = getElectronApi()?.shell
    if (!shell?.toggleSenses) return
    try {
      const next = await shell.toggleSenses()
      if (typeof next === 'boolean') setPaused(next)
    } catch (error) {
      rendererLog.warn('[SensesMonitor] alternar pausa dos sentidos falhou', { error })
    }
  }, [])
  return { sensesPaused: paused, toggleSenses }
}

function pausedChip(t: Translate, onResume: () => void) {
  return (
    <button
      type="button"
      data-testid="senses-paused-chip"
      onClick={onResume}
      aria-label={`${t('shell.senses.paused')}. ${t('shell.senses.resume')}`}
      className="flex cursor-pointer items-center gap-1 rounded-full border border-warn-rim bg-warn-soft px-2.5 py-1 text-caption font-semibold text-warn transition-colors hover:border-warn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Pause size={12} aria-hidden="true" />
      {t('shell.senses.paused')}
    </button>
  )
}

function offWhenPaused(status: SenseStatus, paused: boolean): SenseStatus {
  return paused ? 'off' : status
}

type DotBarProps = {
  t: Translate
  sensesPaused: boolean
  visionStatus: SenseStatus
  listenStatus: SenseStatus
  speakStatus: SenseStatus
  brainStatus: SenseStatus
  memoryStatus: SenseStatus
  labels: ReturnType<typeof buildSenseLabels>
  visionIcon: LucideIcon
  visionLabel: string
  visionDetail?: string
  brainTool: string | null
  speechMuted: boolean
  onUnmuteSpeech: () => void
  onScreenAsk: () => void
  toggleSenses: () => void
}

function SensesDotsBar({
  t,
  sensesPaused,
  visionStatus,
  listenStatus,
  speakStatus,
  brainStatus,
  memoryStatus,
  labels,
  visionIcon: VisionIcon,
  visionLabel,
  visionDetail,
  brainTool,
  speechMuted,
  onUnmuteSpeech,
  onScreenAsk,
  toggleSenses,
}: DotBarProps) {
  const eyeAction = sensesPaused ? toggleSenses : onScreenAsk
  const eyeActionLabel = sensesPaused ? t('shell.senses.resume') : t('shell.palette.screenAsk')
  const toggleLabel = sensesPaused ? t('shell.senses.resume') : t('shell.senses.pause')
  return (
    <fieldset aria-label={t('shell.senses.controls')} className="m-0 flex min-w-0 items-center gap-2 border-0 p-0">
      <SenseDot
        icon={VisionIcon}
        status={visionStatus}
        label={visionLabel}
        detail={visionDetail}
        onActivate={eyeAction}
        activateLabel={eyeActionLabel}
        pressed={sensesPaused ? true : undefined}
      />
      <SenseDot
        icon={Ear}
        status={listenStatus}
        label={labels.listen}
        onActivate={toggleSenses}
        activateLabel={toggleLabel}
        pressed={sensesPaused}
      />
      <SenseDot
        icon={MessageCircle}
        status={speakStatus}
        label={labels.speak}
        detail={speechMuted ? t('shell.senses.speak.unmute') : undefined}
        onActivate={speechMuted ? onUnmuteSpeech : undefined}
        activateLabel={speechMuted ? t('shell.senses.speak.unmute') : undefined}
      />
      <SenseDot icon={Brain} status={brainStatus} label={labels.brain} detail={brainTool ?? undefined} />
      <SenseDot icon={Save} status={memoryStatus} label={labels.memory} />
    </fieldset>
  )
}

export const SensesMonitor = memo(function SensesMonitor({
  micEnabled: micConfigured,
  vadIsSpeaking,
  ttsIsPlaying,
  visionEnabled: visionConfigured,
  memoryEnabled,
  appStatus,
  activeTool,
  speechMutedRemainingMs,
  onUnmuteSpeech,
  onScreenAsk,
}: Props) {
  const { t } = useI18n()
  const { sensesPaused, toggleSenses } = useSensesPauseControl()
  const micEnabled = micConfigured && !sensesPaused
  const visionEnabled = visionConfigured && !sensesPaused
  const speechMuted = speechMutedRemainingMs > 0
  const [senses, setSenses] = useState<SensesState>({
    vision: 'off',
    visionApp: '',
    visionLastAt: null,
    listen: 'off',
    speak: 'off',
    brain: 'idle',
    brainTool: null,
    memory: 'idle',
  })
  const { set: setVisionFade, clear: clearVisionFade } = useTimeoutRef()

  const activity = useActivity()

  useEffect(() => {
    setSenses((s) => ({
      ...s,
      listen: listenStatus(micEnabled, vadIsSpeaking || activity.voice.state === 'listening'),
      // `speaking` vem do main; `ttsIsPlaying` é o áudio tocando aqui. Os dois juntos cobrem a
      // janela entre "a síntese começou" e "o primeiro buffer chegou ao alto-falante".
      speak: speakStatus(speechMuted, ttsIsPlaying, activity.voice.state),
      brain: brainStatus(appStatus, activity.voice.state),
      brainTool: activeTool?.name ?? null,
      memory: memoryEnabled ? 'idle' : 'off',
    }))
  }, [
    micEnabled,
    vadIsSpeaking,
    ttsIsPlaying,
    memoryEnabled,
    appStatus,
    activeTool?.name,
    activity.voice.state,
    speechMuted,
  ])

  // O ciclo de visão acende o indicador em TODA captura, não só nas que geram comentário. O
  // `onScreenObservation` abaixo continua servindo para dizer QUAL app está sendo observado.
  const visionBusy = activity.vision.state !== 'idle'
  const isReadingText = activity.vision.state === 'ocr'

  useEffect(() => {
    const eAPI = getElectronApi()
    if (!eAPI?.runtime?.onScreenObservation) return

    const unsub = eAPI.runtime.onScreenObservation(({ foregroundApp, at }) => {
      clearVisionFade()
      setSenses((s) => ({
        ...s,
        vision: 'active',
        visionApp: foregroundApp?.title ?? foregroundApp?.processName ?? '',
        visionLastAt: at ?? Date.now(),
      }))
      setVisionFade(() => {
        setSenses((s) => ({ ...s, vision: visionEnabled ? 'idle' : 'off' }))
      }, FADE_MS)
    })

    return () => {
      unsub()
      clearVisionFade()
    }
  }, [visionEnabled, clearVisionFade, setVisionFade])

  const ago = senses.visionLastAt
    ? t('shell.senses.ago').replace('{{s}}', String(Math.round((Date.now() - senses.visionLastAt) / 1000)))
    : undefined

  const labels = buildSenseLabels(t, senses, visionEnabled, memoryEnabled, speechMutedRemainingMs, sensesPaused)
  const visionDetail = buildVisionDetail({
    visionEnabled,
    isReadingText,
    ocrRegion: activity.vision.detail,
    app: senses.visionApp,
    ago,
  })

  const visionLabel = isReadingText && !sensesPaused ? t('shell.senses.ocr') : labels.vision

  return (
    <div
      className="flex items-center gap-2 rounded-full border border-border-subtle bg-bg-surface/80 px-3 py-1.5 backdrop-blur-md shadow-md shadow-black/20 hover:border-border-strong transition-colors"
      role="status"
      aria-label={t('shell.senses.aria')}
      data-senses-paused={sensesPaused ? 'true' : 'false'}
    >
      {sensesPaused && pausedChip(t, toggleSenses)}
      <SensesDotsBar
        t={t}
        sensesPaused={sensesPaused}
        visionStatus={offWhenPaused(visionEnabled ? (visionBusy ? 'active' : senses.vision) : 'off', sensesPaused)}
        listenStatus={offWhenPaused(senses.listen, sensesPaused)}
        speakStatus={offWhenPaused(senses.speak, sensesPaused)}
        brainStatus={offWhenPaused(senses.brain, sensesPaused)}
        memoryStatus={offWhenPaused(memoryEnabled ? senses.memory : 'off', sensesPaused)}
        labels={labels}
        visionIcon={isReadingText ? ScanText : Eye}
        visionLabel={visionLabel}
        visionDetail={visionDetail}
        brainTool={senses.brainTool}
        speechMuted={speechMuted}
        onUnmuteSpeech={onUnmuteSpeech}
        onScreenAsk={onScreenAsk}
        toggleSenses={toggleSenses}
      />
    </div>
  )
})
