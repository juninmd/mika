import { Laptop } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { GlassSection, GlassToggle } from './ds'
import { configBool } from './settings-utils'

type Props = {
  config: Record<string, unknown>
  save: (path: string, value: unknown) => Promise<void>
}

/** Coding desk toggle (`VrmCanvas` reads it); VRM skins only, no other engine has the desk. */
export function SkinDeskSection({ config, save }: Props) {
  const { t } = useI18n()
  return (
    <GlassSection title={t('settings.skin.desk.title')} icon={Laptop} description={t('settings.skin.desk.description')}>
      <GlassToggle
        label={t('settings.character.field.codingDesk.label')}
        description={t('settings.character.field.codingDesk.description')}
        configPath="character.codingDesk"
        value={configBool(config, 'character.codingDesk', true)}
        onSave={save}
      />
    </GlassSection>
  )
}
