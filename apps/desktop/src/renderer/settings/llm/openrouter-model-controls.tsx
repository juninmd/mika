import type { Dispatch, SetStateAction } from 'react'
import { BrainIcon, CheckIcon, CoinsIcon, EyeIcon, WrenchIcon } from '../../src/components/Icons'
import { useI18n } from '../../src/hooks/useI18n'
import { FilterChip } from './openrouter-panel-components'

type Toggle = Dispatch<SetStateAction<boolean>>

type CapabilityFiltersProps = {
  onlyFree: boolean
  onlyTools: boolean
  onlyVision: boolean
  onlyReasoning: boolean
  /** Set only on the decision-model screen, which offers a "decision models" chip. */
  onlyDecision?: boolean
  setOnlyDecision?: Toggle
  setOnlyFree: Toggle
  setOnlyTools: Toggle
  setOnlyVision: Toggle
  setOnlyReasoning: Toggle
}

export function CapabilityFilters({
  onlyFree,
  onlyTools,
  onlyVision,
  onlyReasoning,
  onlyDecision,
  setOnlyDecision,
  setOnlyFree,
  setOnlyTools,
  setOnlyVision,
  setOnlyReasoning,
}: CapabilityFiltersProps) {
  const { t } = useI18n()
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <FilterChip
        icon={<CoinsIcon className="h-3 w-3" />}
        label={t('settings.openrouter.panel.filterFree')}
        active={onlyFree}
        onClick={() => setOnlyFree((v) => !v)}
      />
      <FilterChip
        icon={<WrenchIcon className="h-3 w-3" />}
        label={t('settings.openrouter.panel.filterTools')}
        active={onlyTools}
        onClick={() => setOnlyTools((v) => !v)}
      />
      <FilterChip
        icon={<EyeIcon className="h-3 w-3" />}
        label={t('settings.openrouter.panel.filterVision')}
        active={onlyVision}
        onClick={() => setOnlyVision((v) => !v)}
      />
      <FilterChip
        icon={<BrainIcon className="h-3 w-3" />}
        label={t('settings.openrouter.panel.filterReasoning')}
        active={onlyReasoning}
        onClick={() => setOnlyReasoning((v) => !v)}
      />
      {setOnlyDecision && (
        <FilterChip
          icon={<EyeIcon className="h-3 w-3" />}
          label={t('settings.openrouter.panel.filterDecision')}
          active={Boolean(onlyDecision)}
          onClick={() => setOnlyDecision((v) => !v)}
        />
      )}
    </div>
  )
}

export function ActiveModelBadge({
  activeModel,
  inheritedModel,
  onInherit,
}: {
  activeModel: string
  /** Model used while nothing is picked here; absent on the screens where empty means none. */
  inheritedModel?: string
  onInherit: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-warn-rim bg-warn/[0.06] p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-warn-soft text-warn">
        <CheckIcon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="vt-label text-warn">{t('settings.openrouter.panel.activeModel')}</div>
        <div className="truncate tabular-nums text-sm font-medium text-text-main">
          {activeModel || inheritedModel || t('settings.openrouter.panel.noneSelected')}
        </div>
        {!activeModel && inheritedModel && (
          <p className="mt-0.5 text-caption text-text-muted">{t('settings.openrouter.panel.inheritedModel')}</p>
        )}
      </div>
      {activeModel && inheritedModel && (
        <button
          type="button"
          onClick={onInherit}
          className="shrink-0 rounded-xl border border-border-subtle bg-surface-raise px-3 py-1.5 text-xs font-bold text-text-muted transition hover:border-border-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.openrouter.panel.useInheritedModel')}
        </button>
      )}
    </div>
  )
}
