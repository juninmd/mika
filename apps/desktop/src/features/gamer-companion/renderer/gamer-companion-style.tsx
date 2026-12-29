import { GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { PerGameChoices } from './gamer-per-game-choices'

const STYLES = ['quiet', 'playful', 'helpful'] as const

/** Roadmap #4: how Mika keeps company in each game (`companion_style.rs`); games left out keep the global settings. */
export function GamerCompanionStyle({
  t,
  config,
  onSave,
}: {
  t: Translate
  config: FeatureComponentProps['config']
  onSave: FeatureComponentProps['onSave']
}) {
  const choices = STYLES.map((value) => ({
    value,
    label: t(`settings.gamerCompanion.field.companionStyleByGame.option.${value}`),
  }))
  return (
    <GlassCard span="full" data-testid="companion-style">
      <SectionHeader
        title={t('settings.gamerCompanion.field.companionStyleByGame.label')}
        description={t('settings.gamerCompanion.field.companionStyleByGame.description')}
        className="mb-3"
      />
      <ul className="mm-stagger mb-4 grid gap-2 md:grid-cols-3">
        {STYLES.map((style) => (
          <li key={style} className="rounded-xl border border-border-subtle bg-surface-raise/40 px-3 py-2">
            <p className="text-xs font-bold text-text-main">
              {t(`settings.gamerCompanion.field.companionStyleByGame.option.${style}`)}
            </p>
            <p className="text-caption text-text-muted">
              {t(`settings.gamerCompanion.companionStyle.explain.${style}`)}
            </p>
          </li>
        ))}
      </ul>
      <PerGameChoices
        t={t}
        config={config}
        onSave={onSave}
        path="gamer-companion.companionStyleByGame"
        choices={choices}
        removeLabel={(game) => t('settings.gamerCompanion.companionStyle.remove', { game })}
      />
    </GlassCard>
  )
}
