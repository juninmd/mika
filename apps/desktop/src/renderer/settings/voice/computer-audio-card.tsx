import type { TranslationDict } from '@mika/sdk/i18n'
import { GlassCard, GlassToggle, SectionHeader, TestResultNote, usePluginTest } from '@mika/sdk-ui/settings'
import { Ear } from 'lucide-react'
import { configBool } from '../../src/components/settings/settings-utils'
import { useI18n } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import { type ComputerAudioAnswer, describeWhatWasHeard } from './computer-audio-test'

const SYSTEM_NOTES: Partial<Record<string, keyof TranslationDict>> = {
  darwin: 'settings.voiceStt.computerAudio.macPermission',
  linux: 'settings.voiceStt.computerAudio.waylandWarning',
}
const CLOUD_PROVIDERS = new Set(['groq-whisper', 'openai-whisper'])

type Props = {
  cfg: Record<string, unknown>
  asrProvider: string
  boolSave: (path: string, value: boolean) => Promise<void>
}

/** The switch of `voice/computer_audio`, and a button that does what Mika does when she listens. */
export function ComputerAudioCard({ cfg, asrProvider, boolSave }: Props) {
  const { t } = useI18n()
  const enabled = configBool(cfg, 'voice.computerAudio', false)
  const systemNote = SYSTEM_NOTES[getElectronApi().platform]
  const { status, message, isTesting, runTest } = usePluginTest({
    testFn: async () => {
      const answer = await getElectronApi().runtime.executeTool('computer_audio', { seconds: 30 })
      return describeWhatWasHeard(answer as ComputerAudioAnswer, t)
    },
    runningMessage: t('settings.voiceStt.computerAudio.test.running'),
    resetDelayMs: 0,
  })
  return (
    <GlassCard span="full" data-testid="computer-audio-card">
      <SectionHeader
        title={t('settings.voiceStt.computerAudio.title')}
        description={t('settings.voiceStt.computerAudio.description')}
        className="mb-3"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <GlassToggle
          label={t('settings.voiceStt.computerAudio.enabled.label')}
          configPath="voice.computerAudio"
          value={enabled}
          onSave={boolSave}
        />
        {enabled && (
          <button
            type="button"
            disabled={isTesting}
            onClick={() => void runTest()}
            className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-3 py-1.5 text-caption font-bold text-text-main transition hover:border-border-strong active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
          >
            <Ear size={14} aria-hidden="true" />
            {t('settings.voiceStt.computerAudio.test.label')}
          </button>
        )}
      </div>
      {enabled && message && <TestResultNote status={status} message={message} className="mt-3" />}
      {enabled && systemNote && <p className="mt-3 text-caption text-text-muted">{t(systemNote)}</p>}
      {enabled && CLOUD_PROVIDERS.has(asrProvider) && (
        <p className="mt-3 text-caption text-warn" role="note">
          {t('settings.voiceStt.computerAudio.cloudWarning')}
        </p>
      )}
      {enabled && asrProvider === 'browser' && (
        <p className="mt-3 text-caption text-warn" role="note">
          {t('settings.voiceStt.computerAudio.browserWarning')}
        </p>
      )}
    </GlassCard>
  )
}
