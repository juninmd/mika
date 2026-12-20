import { Music } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { GlassSection, GlassToggle } from './ds'
import { configBool } from './settings-utils'

type Props = {
  config: Record<string, unknown>
  save: (path: string, value: unknown) => Promise<void>
}

/** Beat sway toggle (`useMusicSway` reads it in the avatar canvases). */
export function SkinMusicSection({ config, save }: Props) {
  const { t } = useI18n()
  return (
    <GlassSection
      title={t('settings.skin.music.title')}
      icon={Music}
      description={t('settings.skin.music.description')}
    >
      <GlassToggle
        label={t('settings.character.field.musicSway.label')}
        description={t('settings.character.field.musicSway.description')}
        configPath="character.musicSway"
        value={configBool(config, 'character.musicSway', true)}
        onSave={save}
      />
    </GlassSection>
  )
}
