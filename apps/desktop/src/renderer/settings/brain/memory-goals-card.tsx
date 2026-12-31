import { AuroraField, GlassCard, SectionLabel } from '@mika/sdk-ui/settings'
import { Loader2, Plus, Target, Trash2 } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import type { GoalEntry } from './memory-types'

const MAX_DESCRIPTION_CHARS = 160

type MemoryGoalsCardProps = {
  goals: GoalEntry[]
  newGoal: string
  onNewGoalChange: (value: string) => void
  onAdd: () => void
  onDelete: (id: string) => void
  busy: boolean
  writeBlocked: boolean
}

function GoalRow({ goal, onDelete }: { goal: GoalEntry; onDelete: (id: string) => void }) {
  const { t } = useI18n()
  return (
    <li
      data-testid="memory-goal"
      className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raise px-3 py-2"
    >
      <span className="min-w-0 break-words text-sm text-text-main">{goal.description}</span>
      <div className="flex shrink-0 items-center gap-2">
        <span
          data-testid="memory-goal-priority"
          className="rounded-full border border-accent-rim bg-accent-soft px-2 py-0.5 text-caption font-semibold tabular-nums text-accent"
        >
          <span className="sr-only">{t('settings.memory.goals.priority', { priority: goal.priority })}</span>
          <span aria-hidden="true">P{goal.priority}</span>
        </span>
        <button
          type="button"
          onClick={() => onDelete(goal.id)}
          aria-label={t('settings.memory.goals.delete', { description: goal.description })}
          className="shrink-0 rounded-md p-1.5 text-text-muted hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>
    </li>
  )
}

/** The hidden goals injected into every turn: see them, add one and delete any of them. */
export function MemoryGoalsCard({
  goals,
  newGoal,
  onNewGoalChange,
  onAdd,
  onDelete,
  busy,
  writeBlocked,
}: MemoryGoalsCardProps) {
  const { t } = useI18n()
  const canAdd = !writeBlocked && !busy && newGoal.trim().length > 0

  return (
    <GlassCard hover={false} span="full">
      <SectionLabel icon={Target} count={goals.length}>
        {t('settings.memory.goals.title')}
      </SectionLabel>
      <p className="text-caption text-text-muted">{t('settings.memory.goals.description')}</p>
      <ul className="mt-3 space-y-1.5" data-testid="memory-goals">
        {goals.length === 0 && (
          <li className="text-xs text-text-muted" data-testid="memory-goals-empty">
            {t('settings.memory.goals.empty')}
          </li>
        )}
        {goals.map((goal) => (
          <GoalRow key={goal.id} goal={goal} onDelete={onDelete} />
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <AuroraField
            label={t('settings.memory.goals.addLabel')}
            hideLabel
            value={newGoal}
            onChange={(value) => onNewGoalChange(value.slice(0, MAX_DESCRIPTION_CHARS))}
            onSubmit={() => canAdd && onAdd()}
            placeholder={t('settings.memory.goals.placeholder')}
            disabled={writeBlocked || busy}
          />
        </div>
        <button
          type="button"
          onClick={onAdd}
          disabled={!canAdd}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-accent-rim bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:bg-surface-raise-strong disabled:text-text-muted"
        >
          {busy ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} aria-hidden="true" />}
          {t('settings.memory.goals.addButton')}
        </button>
      </div>
    </GlassCard>
  )
}
