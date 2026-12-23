import { AuroraField, GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { useI18n } from '../../src/hooks/useI18n'

/** Engines with a prompt: local Whisper and the Groq/OpenAI Whisper APIs (`voice/vocabulary.rs`). */
const PROMPTED_PROVIDERS = new Set(['electron', 'local-whisper', 'groq-whisper', 'openai-whisper'])

type Props = {
  cfg: Record<string, unknown>
  asrProvider: string
  onSave: (path: string, value: unknown) => Promise<void>
}

/** "Palavras que você usa": names the speech recognizer keeps getting wrong, sent as its prompt. */
export function VocabularyCard({ cfg, asrProvider, onSave }: Props) {
  const { t } = useI18n()
  return (
    <GlassCard span="full" data-testid="vocabulary-card">
      <SectionHeader
        title={t('settings.voiceStt.vocabulary.title')}
        description={t('settings.voiceStt.vocabulary.description')}
        className="mb-3"
      />
      <AuroraField
        label={t('settings.voiceStt.vocabulary.label')}
        configPath="voice.vocabulary"
        config={cfg}
        type="textarea"
        rows={3}
        placeholder={t('settings.voiceStt.vocabulary.placeholder')}
        onSave={onSave}
      />
      {!PROMPTED_PROVIDERS.has(asrProvider) && (
        <p className="mt-3 text-caption text-warn" role="note">
          {t('settings.voiceStt.vocabulary.engineNote')}
        </p>
      )}
    </GlassCard>
  )
}
