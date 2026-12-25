import { AudioLines, Square } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { useMicPlayback } from '../../hooks/useMicPlayback'

const LABEL = {
  idle: 'settings.audioDevices.playback.record',
  recording: 'settings.audioDevices.playback.recording',
  playing: 'settings.audioDevices.playback.playing',
} as const

export function MicPlaybackTest({ deviceId }: { deviceId: string }) {
  const { t } = useI18n()
  const { phase, micFailed, playbackFailed, toggle } = useMicPlayback(deviceId)
  const Icon = phase === 'idle' ? AudioLines : Square
  return (
    <div className="mt-4 border-t border-border-subtle pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-[12rem] flex-1 text-caption text-text-muted">
          {t('settings.audioDevices.playback.description')}
        </p>
        <button
          type="button"
          onClick={toggle}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-caption font-bold transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
            phase === 'recording'
              ? 'border-danger-rim bg-danger-soft text-danger'
              : 'border-border-subtle bg-surface-raise text-text-main hover:border-border-strong'
          }`}
        >
          <Icon size={13} aria-hidden="true" />
          <span aria-live="polite">{t(LABEL[phase])}</span>
        </button>
      </div>
      {(micFailed || playbackFailed) && (
        <p role="alert" className="mt-2 text-caption text-danger">
          {t(micFailed ? 'settings.audioDevices.deviceError' : 'settings.audioPreview.failed')}
        </p>
      )}
    </div>
  )
}
