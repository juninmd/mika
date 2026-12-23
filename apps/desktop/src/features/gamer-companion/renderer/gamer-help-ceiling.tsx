import { GlassCard, GlassSelect, SectionHeader } from '@mika/sdk-ui/settings'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import { configStr } from '../../../renderer/src/components/settings/settings-utils'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { PerGameChoices } from './gamer-per-game-choices'

const LEVELS = ['hint', 'tip', 'solution'] as const

/**
 * How much Mika may reveal when asked for help: a global ceiling plus one per game. The Rust side
 * (`game_knowledge_tool::help_ceiling`) caps every help level, including an explicit request.
 */
export function GamerHelpCeiling({
  t,
  config,
  onSave,
}: {
  t: Translate
  config: FeatureComponentProps['config']
  onSave: FeatureComponentProps['onSave']
}) {
  const options = LEVELS.map((value) => ({
    value,
    label: t(`settings.gamerCompanion.field.helpCeiling.option.${value}`),
  }))

  return (
    <GlassCard span="full" data-testid="help-ceiling">
      <SectionHeader
        title={t('settings.gamerCompanion.field.helpCeiling.label')}
        description={t('settings.gamerCompanion.field.helpCeiling.description')}
        className="mb-3"
      />
      <GlassSelect
        label={t('settings.gamerCompanion.field.helpCeiling.label')}
        configPath="gamer-companion.helpCeiling"
        options={options}
        config={{ 'gamer-companion.helpCeiling': configStr(config, 'gamer-companion.helpCeiling', 'solution') }}
        onSave={onSave as (path: string, value: string) => Promise<void>}
      />
      <p className="mb-2 mt-4 text-caption uppercase tracking-[0.12em] text-text-muted">
        {t('settings.gamerCompanion.field.helpCeilingByGame.label')}
      </p>
      <p className="mb-3 text-caption text-text-muted">
        {t('settings.gamerCompanion.field.helpCeilingByGame.description')}
      </p>
      <PerGameChoices
        t={t}
        config={config}
        onSave={onSave}
        path="gamer-companion.helpCeilingByGame"
        choices={options}
        removeLabel={(game) => t('settings.gamerCompanion.helpCeiling.remove', { game })}
      />
    </GlassCard>
  )
}
