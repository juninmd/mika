import { AuroraField, GlassCard, GlassSlider, GlassToggle, SectionHeader } from '@mika/sdk-ui/settings'
import { configBool, configNum, configStr } from '../../src/components/settings/settings-utils'
import { useI18n } from '../../src/hooks/useI18n'

const CLOUD_PROVIDERS = new Set(['browser', 'groq-whisper', 'openai-whisper'])

type Props = {
  cfg: Record<string, unknown>
  asrProvider: string
  onSave: (path: string, value: unknown) => Promise<void>
  boolSave: (path: string, value: boolean) => Promise<void>
  numSave: (path: string, value: number) => Promise<void>
}

/** The gate itself lives in `renderer/src/lib/wake-word.ts`; this card only edits its three settings. */
export function WakeWordCard({ cfg, asrProvider, onSave, boolSave, numSave }: Props) {
  const { t } = useI18n()
  const enabled = configBool(cfg, 'voice.wakeWordEnabled', false)
  const word = configStr(cfg, 'voice.wakeWord', 'Mika')
  return (
    <GlassCard span="full" data-testid="wake-word-card">
      <SectionHeader
        title={t('settings.voiceStt.wakeWord.title')}
        description={t('settings.voiceStt.wakeWord.description', { word })}
        className="mb-3"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <GlassToggle
          label={t('settings.voiceStt.wakeWord.enabled.label')}
          configPath="voice.wakeWordEnabled"
          value={enabled}
          onSave={boolSave}
        />
        <AuroraField
          label={t('settings.voiceStt.wakeWord.word.label')}
          configPath="voice.wakeWord"
          config={cfg}
          onSave={onSave}
        />
        <GlassSlider
          label={t('settings.voiceStt.wakeWord.window.label')}
          configPath="voice.wakeWordWindowSeconds"
          value={configNum(cfg, 'voice.wakeWordWindowSeconds', 30)}
          min={5}
          max={300}
          step={5}
          showValue={(v) => `${Math.round(v)}s`}
          disabled={!enabled}
          onSave={numSave}
        />
      </div>
      {enabled && CLOUD_PROVIDERS.has(asrProvider) && (
        <p className="mt-3 text-caption text-warn" role="note">
          {t('settings.voiceStt.wakeWord.cloudWarning')}
        </p>
      )}
    </GlassCard>
  )
}
