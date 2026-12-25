import { GlassSlider, usePluginTest } from '@mika/sdk-ui/settings'
import type { ReactNode } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { usePreviewAudio } from '../../src/hooks/usePreviewAudio'
import { audioMimeFromBase64 } from './tts-provider-constants'

export interface UseTtsAudioTestOptions {
  testFn: () => Promise<{ ok: boolean; message?: string; audio?: string }>
  runningMessage: string
}

// Runs the TTS test and plays the resulting audio; a repeated click stops the previous audio instead of overlapping two.
export function useTtsAudioTest({ testFn, runningMessage }: UseTtsAudioTestOptions) {
  const { t } = useI18n()
  const { playingId, failed, play, stop } = usePreviewAudio()
  const { status, message, runTest } = usePluginTest({
    testFn,
    runningMessage,
    onAudio: (audio) => void play('tts-test', `data:${audioMimeFromBase64(audio)};base64,${audio}`),
    resetDelayMs: 0,
  })

  const handleTestClick = async (): Promise<void> => {
    if (playingId) return stop()
    stop()
    await runTest()
  }

  return {
    status: failed ? ('error' as const) : status,
    result: failed ? t('settings.audioPreview.failed') : message,
    isPlaying: playingId !== null,
    handleTestClick,
  }
}

export interface TtsSettingsCardProps {
  children: ReactNode
}

/** Body of the selected provider's details panel; the panel header already names the provider. */
export function TtsSettingsCard({ children }: TtsSettingsCardProps) {
  return <div>{children}</div>
}

export interface TextLimitTimeoutSlidersProps {
  className?: string
  textLimitPath: string
  textLimit: number
  timeoutPath: string
  timeoutMs: number
  onSave: (path: string, value: number) => Promise<void>
}

export function TextLimitTimeoutSliders({
  className = '',
  textLimitPath,
  textLimit,
  timeoutPath,
  timeoutMs,
  onSave,
}: TextLimitTimeoutSlidersProps) {
  const { t } = useI18n()
  return (
    <div className={`grid grid-cols-2 gap-3 ${className}`}>
      <GlassSlider
        label={t('settings.voiceTts.field.textLimit.label')}
        configPath={textLimitPath}
        value={textLimit}
        min={500}
        max={5000}
        step={100}
        showValue={(v) => `${v}`}
        onSave={onSave}
      />
      <GlassSlider
        label={t('settings.voiceTts.field.timeoutMs.label')}
        configPath={timeoutPath}
        value={timeoutMs}
        min={5000}
        max={60000}
        step={1000}
        showValue={(v) => `${v}ms`}
        onSave={onSave}
      />
    </div>
  )
}
