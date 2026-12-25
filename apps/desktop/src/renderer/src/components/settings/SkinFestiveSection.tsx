import { PartyPopper } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { DEFAULT_FESTIVE_LOOK, FESTIVE_LOOKS, type FestiveLook } from '../../lib/festive-calendar'
import { GlassSection, GlassSelect, GlassToggle } from './ds'
import { configBool, configStr } from './settings-utils'

type Props = {
  config: Record<string, unknown>
  save: (path: string, value: unknown) => Promise<void>
}

const LABELS = {
  auto: 'settings.character.field.festiveLook.option.auto',
  off: 'settings.character.field.festiveLook.option.off',
  christmas: 'settings.character.field.festiveLook.option.christmas',
  'new-year': 'settings.character.field.festiveLook.option.newYear',
  carnival: 'settings.character.field.festiveLook.option.carnival',
  easter: 'settings.character.field.festiveLook.option.easter',
  'geek-pride': 'settings.character.field.festiveLook.option.geekPride',
  valentines: 'settings.character.field.festiveLook.option.valentines',
  'festa-junina': 'settings.character.field.festiveLook.option.festaJunina',
  halloween: 'settings.character.field.festiveLook.option.halloween',
} as const satisfies Record<FestiveLook, string>

/** What she wears and what falls on the screen on each date (`useFestive` reads both in the render windows). */
export function SkinFestiveSection({ config, save }: Props) {
  const { t } = useI18n()
  const look = configStr(config, 'character.festiveLook') || DEFAULT_FESTIVE_LOOK
  return (
    <GlassSection
      title={t('settings.skin.festive.title')}
      icon={PartyPopper}
      description={t('settings.skin.festive.description')}
    >
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <GlassSelect
          label={t('settings.character.field.festiveLook.label')}
          description={t('settings.character.field.festiveLook.description')}
          configPath="character.festiveLook"
          config={config}
          options={FESTIVE_LOOKS.map((value) => ({ value, label: t(LABELS[value]) }))}
          onSave={save}
        />
        <GlassToggle
          label={t('settings.character.field.festiveEffects.label')}
          description={t('settings.character.field.festiveEffects.description')}
          configPath="character.festiveEffects"
          value={configBool(config, 'character.festiveEffects', true)}
          disabled={look === 'off'}
          onSave={save}
        />
      </div>
    </GlassSection>
  )
}
