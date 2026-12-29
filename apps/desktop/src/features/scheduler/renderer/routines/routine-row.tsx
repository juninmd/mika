import { ConfirmButton, GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { History, Pencil, Play, Trash2 } from 'lucide-react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { describeTrigger, formatMoment, routineState } from './routine-format'
import { RoutineHistory } from './routine-history'
import type { Routine } from './routine-types'

export type RowActions = {
  onToggle: (routine: Routine, enabled: boolean) => void
  onRunNow: (routine: Routine) => void
  onEdit: (routine: Routine) => void
  onRemove: (routine: Routine) => void
  onToggleHistory: (routine: Routine) => void
}

const BTN_CLS =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1.5 text-caption text-text-muted transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'

export function RoutineRow(props: {
  routine: Routine
  busy: boolean
  disabled: boolean
  historyOpen: boolean
  refreshKey: number
  actions: RowActions
}) {
  const { routine, busy, disabled, historyOpen, refreshKey, actions } = props
  const { t, locale } = useI18n()
  const state = routineState(routine)
  const when = routine.nextRunAt ? formatMoment(routine.nextRunAt, new Date(), locale, t) : null
  return (
    <li className="rounded-xl border border-border-subtle bg-surface-raise/40 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-text-main">{routine.name}</p>
          <p className="mt-0.5 line-clamp-2 text-caption text-text-subtle">{routine.prompt}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-text-muted">
            <span className="font-semibold text-accent">{describeTrigger(routine, locale, t)}</span>
            {when && state === 'active' && (
              <span>
                {t('settings.scheduler.due.next')} <span className="font-semibold text-text-main">{when}</span>
              </span>
            )}
            {routine.lastRunAt && (
              <span>
                {t('settings.routines.lastRun', { when: formatMoment(routine.lastRunAt, new Date(), locale, t) })}
              </span>
            )}
            <span>{t('settings.routines.runCount', { runs: String(routine.runCount) })}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <StatusPill variant={state === 'active' ? 'ok' : 'inactive'} label={t(`settings.routines.state.${state}`)} />
          {state !== 'done' && (
            <GlassToggle
              hideLabel
              label={`${t('settings.routines.toggleLabel')}: ${routine.name}`}
              value={routine.enabled}
              disabled={disabled || busy}
              onChange={(on) => actions.onToggle(routine, on)}
            />
          )}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={BTN_CLS}
          disabled={disabled || busy}
          onClick={() => actions.onRunNow(routine)}
          aria-label={`${t('settings.routines.runNow')}: ${routine.name}`}
        >
          <Play size={11} aria-hidden="true" />
          {t('settings.routines.runNow')}
        </button>
        <button
          type="button"
          className={BTN_CLS}
          disabled={disabled || busy}
          onClick={() => actions.onEdit(routine)}
          aria-label={`${t('settings.scheduler.edit.button')}: ${routine.name}`}
        >
          <Pencil size={11} aria-hidden="true" />
          {t('settings.scheduler.edit.button')}
        </button>
        <button
          type="button"
          className={BTN_CLS}
          aria-expanded={historyOpen}
          onClick={() => actions.onToggleHistory(routine)}
          aria-label={`${t('settings.routines.history.title')}: ${routine.name}`}
        >
          <History size={11} aria-hidden="true" />
          {t('settings.routines.history.title')}
        </button>
        <ConfirmButton
          icon={Trash2}
          label={t('settings.scheduler.panel.removeButton')}
          confirmLabel={t('settings.scheduler.panel.removeConfirmLabel')}
          cancelLabel={t('settings.scheduler.panel.removeCancelLabel')}
          ariaLabel={`${t('settings.scheduler.panel.removeButton')}: ${routine.name}`}
          disabled={disabled || busy}
          onConfirm={() => actions.onRemove(routine)}
        />
      </div>
      {historyOpen && (
        <div className="mt-3 border-t border-border-subtle pt-3">
          <RoutineHistory routineId={routine.id} refreshKey={refreshKey} />
        </div>
      )}
    </li>
  )
}
