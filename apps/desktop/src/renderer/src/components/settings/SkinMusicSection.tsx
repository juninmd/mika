import { Ear, Music } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { navigateSettingsTab } from '../../lib/settings-navigation'
import { GlassSection, GlassToggle } from './ds'
import { configBool } from './settings-utils'

type Props = {
  config: Record<string, unknown>
  save: (path: string, value: unknown) => Promise<void>
}

/** Dance toggle (`useMusicSway`), and the way to the switch that lets her hear the songs of the computer. */
export function SkinMusicSection({ config, save }: Props) {
  const { t } = useI18n()
  const dances = configBool(config, 'character.musicSway', true)
  const hears = configBool(config, 'voice.computerAudio', false)
  return (
    <GlassSection
      title={t('settings.skin.music.title')}
      icon={Music}
      description={t('settings.skin.music.description')}
      actions={
        dances &&
        !hears && (
          <button
            type="button"
            onClick={() => navigateSettingsTab('stt')}
            className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1 text-caption font-semibold text-text-main transition hover:border-border-strong hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:scale-95"
          >
            <Ear size={14} aria-hidden="true" />
            {t('settings.voiceStt.computerAudio.enabled.label')}
          </button>
        )
      }
    >
      <GlassToggle
        label={t('settings.character.field.musicSway.label')}
        description={t('settings.character.field.musicSway.description')}
        configPath="character.musicSway"
        value={dances}
        onSave={save}
      />
    </GlassSection>
  )
}
