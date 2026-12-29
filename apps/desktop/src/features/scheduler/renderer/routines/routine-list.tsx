import { toDisplayError } from '@mika/sdk-ui'
import { GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { CalendarClock, Coffee, Droplets, type LucideIcon, Sunrise } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../../renderer/src/store/useUIStore'
import { routineApi } from './routine-api'
import { EMPTY_DRAFT } from './routine-draft'
import { RoutineRow, type RowActions } from './routine-row'
import type { Routine, RoutineDraft } from './routine-types'

type Props = {
  routines: Routine[]
  loading: boolean
  error: string | null
  disabled: boolean
  refreshKey: number
  onChanged: () => Promise<void>
  onEdit: (routine: Routine) => void
  onPreset: (draft: RoutineDraft) => void
}

type Preset = { icon: LucideIcon; key: 'water' | 'checkin' | 'break'; draft: Partial<RoutineDraft> }
const PRESETS: Preset[] = [
  { icon: Droplets, key: 'water', draft: { mode: 'interval', amount: '2', unit: 'hours' } },
  { icon: Sunrise, key: 'checkin', draft: { mode: 'daily', time: '09:00' } },
  { icon: Coffee, key: 'break', draft: { mode: 'interval', amount: '1', unit: 'hours' } },
]

export function RoutineList({ routines, loading, error, disabled, refreshKey, onChanged, onEdit, onPreset }: Props) {
  const { t } = useI18n()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [historyId, setHistoryId] = useState<string | null>(null)

  const run = useCallback(
    async (routine: Routine, work: () => Promise<unknown>, fallback: string, success?: string) => {
      setBusyId(routine.id)
      try {
        await work()
        if (success) useUIStore.getState().addNotification('success', success)
        await onChanged()
      } catch (err) {
        useUIStore.getState().addNotification('error', toDisplayError(err, fallback))
      } finally {
        setBusyId(null)
      }
    },
    [onChanged],
  )

  const fail = t('settings.routines.error.action')
  const actions: RowActions = {
    onToggle: (r, on) => void run(r, () => (on ? routineApi.resume(r.id, fail) : routineApi.pause(r.id, fail)), fail),
    onRunNow: (r) => void run(r, () => routineApi.runNow(r.id, fail), fail, t('settings.routines.runStarted')),
    onEdit,
    onRemove: (r) => void run(r, () => routineApi.remove(r.id, fail), fail),
    onToggleHistory: (r) => setHistoryId((id) => (id === r.id ? null : r.id)),
  }

  return (
    <GlassCard>
      <SectionHeader
        title={t('settings.routines.list.title')}
        badge={loading ? undefined : String(routines.length)}
        className="mb-4"
      />
      {error && (
        <div role="alert" className="mb-3 rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs text-warn">
          {error}
        </div>
      )}
      {loading ? (
        <p className="py-4 text-center text-xs text-text-muted animate-pulse">{t('settings.routines.loading')}</p>
      ) : routines.length === 0 ? (
        <EmptyState disabled={disabled} onPreset={onPreset} />
      ) : (
        <ul className="mm-stagger max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
          {routines.map((routine) => (
            <RoutineRow
              key={routine.id}
              routine={routine}
              busy={busyId === routine.id}
              disabled={disabled}
              historyOpen={historyId === routine.id}
              refreshKey={refreshKey}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </GlassCard>
  )
}

function EmptyState({ disabled, onPreset }: { disabled: boolean; onPreset: (draft: RoutineDraft) => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center justify-center py-6 text-center">
      <CalendarClock size={28} className="mb-2 text-text-muted/60" aria-hidden="true" />
      <p className="text-xs font-semibold text-text-muted">{t('settings.routines.list.empty')}</p>
      <p className="mt-1 max-w-xs text-caption text-text-subtle">{t('settings.routines.list.emptyHint')}</p>
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            disabled={disabled}
            onClick={() =>
              onPreset({
                ...EMPTY_DRAFT,
                ...p.draft,
                name: t(`settings.routines.preset.${p.key}.name`),
                prompt: t(`settings.routines.preset.${p.key}.prompt`),
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-raise/60 px-2.5 py-1 text-caption font-bold text-text-main transition hover:border-accent-rim hover:bg-accent-soft hover:text-accent active:scale-95 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <p.icon aria-hidden="true" size={14} />
            {t(`settings.routines.preset.${p.key}.name`)}
          </button>
        ))}
      </div>
    </div>
  )
}
