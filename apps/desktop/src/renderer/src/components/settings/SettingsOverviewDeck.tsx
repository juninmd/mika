import { LayoutDashboard } from 'lucide-react'
import { useLlmStatus } from '../../../settings/llm/use-llm-status'
import { useI18n } from '../../hooks/useI18n'
import { getTheme, THEMES } from '../../themes'
import { PageHero, StatTile } from './ds'
import { PerformanceProfileCard } from './PerformanceProfileCard'
import { configStr, getResolvedModel, truncate } from './settings-utils'
import { WindowModeCard } from './WindowModeCard'

type SettingsOverviewDeckProps = {
  config: Record<string, unknown>
  onSelectTab: (tabId: string) => void
  onSave: (path: string, value: string) => Promise<void>
}

export function SettingsOverviewDeck({ config, onSelectTab, onSave }: SettingsOverviewDeckProps) {
  const { t } = useI18n()
  const currentProvider = configStr(config, 'llm.provider', 'google')
  const currentModel = getResolvedModel(config, currentProvider)
  const currentThemeId = configStr(config, 'character.theme', THEMES[0].id)
  const currentTheme = getTheme(currentThemeId)
  const { status: llmStatus } = useLlmStatus()

  return (
    <div className="space-y-6">
      <PageHero
        headingId="deck-hero-title"
        title={t('settings.overview.title')}
        description={t('settings.overview.description')}
        icon={LayoutDashboard}
        aside={
          <>
            <StatTile
              label={t('settings.overview.llmLabel')}
              value={truncate(currentProvider, 14) + (currentModel ? ` · ${truncate(currentModel, 14)}` : '')}
              hint={t('settings.overview.llmHint')}
              tone={llmStatus ? (llmStatus.ready ? 'ok' : 'warn') : 'neutral'}
              onClick={() => onSelectTab('llm')}
            />
            <StatTile
              label={t('settings.overview.themeLabel')}
              value={currentTheme.name}
              hint={t('settings.overview.themeHint')}
              onClick={() => onSelectTab('character')}
            />
          </>
        }
      />
      <PerformanceProfileCard config={config} onSave={onSave} />
      <WindowModeCard />
    </div>
  )
}
