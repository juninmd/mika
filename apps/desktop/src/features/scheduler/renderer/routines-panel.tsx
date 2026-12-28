import { toDisplayError } from '@mika/sdk-ui'
import { BentoGrid, GlassCard, GlassSection, StatTile } from '@mika/sdk-ui/settings'
import { Bot, Repeat } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { configBool } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { routineApi } from './routines/routine-api'
import { draftFromRoutine } from './routines/routine-draft'
import { RoutineForm } from './routines/routine-form'
import { formatMoment, routineState } from './routines/routine-format'
import { RoutineList } from './routines/routine-list'
import type { Routine, RoutineDraft } from './routines/routine-types'

type Props = {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

/** The screen refreshes on its own: a routine fires in the background and its "last run" must follow. */
const REFRESH_MS = 15_000

export function RoutinesPanel({ config }: Props) {
  const { t, locale } = useI18n()
  const enabled = configBool(config, 'scheduler.enabled', true)
  const [routines, setRoutines] = useState<Routine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [preset, setPreset] = useState<RoutineDraft | null>(null)
  const [editing, setEditing] = useState<Routine | null>(null)

  const load = useCallback(async () => {
    try {
      setRoutines(await routineApi.list(t('settings.routines.error.load')))
      setError(null)
    } catch (err) {
      setError(toDisplayError(err, t('settings.routines.error.load')))
    } finally {
      setLoading(false)
      setTick((n) => n + 1)
    }
  }, [t])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const stats = useMemo(() => summarize(routines), [routines])
  const startEdit = (routine: Routine) => {
    setEditing(routine)
    setPreset(draftFromRoutine(routine))
  }
  const stopEdit = () => {
    setEditing(null)
    setPreset(null)
  }
  const saved = async () => {
    stopEdit()
    await load()
  }

  return (
    <GlassSection
      title={t('settings.routines.tab.label')}
      icon={Repeat}
      badge={t('settings.routines.panel.badge')}
      description={t('settings.routines.panel.description')}
    >
      <BentoGrid cols="auto">
        {!enabled && (
          <div
            role="status"
            className="col-span-full basis-full rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs leading-relaxed text-warn"
          >
            {t('settings.routines.panel.disabledNotice')}
          </div>
        )}
        <GlassCard span="full" hover={false}>
          <div className="grid grid-cols-3 gap-3">
            <StatTile label={t('settings.routines.stat.active')} value={stats.active} />
            <StatTile label={t('settings.routines.stat.paused')} value={stats.paused} />
            <StatTile
              label={t('settings.routines.stat.next')}
              value={stats.next ? formatMoment(stats.next, new Date(), locale, t) : '—'}
            />
          </div>
        </GlassCard>
        <RoutineForm preset={preset} editing={editing} disabled={!enabled} onSaved={saved} onCancelEdit={stopEdit} />
        <RoutineList
          routines={routines}
          loading={loading}
          error={error}
          disabled={!enabled}
          refreshKey={tick}
          onChanged={load}
          onEdit={startEdit}
          onPreset={setPreset}
        />
        <GlassCard span="full" hover={false}>
          <div className="flex items-start gap-3">
            <Bot size={16} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
            <div>
              <h4 className="text-sm font-semibold text-text-main">{t('settings.routines.info.title')}</h4>
              <p className="mt-1 text-xs leading-relaxed text-text-muted">{t('settings.routines.info.text')}</p>
            </div>
          </div>
        </GlassCard>
      </BentoGrid>
    </GlassSection>
  )
}

function summarize(routines: Routine[]): { active: number; paused: number; next: number | null } {
  const active = routines.filter((r) => r.enabled)
  const times = active.flatMap((r) => (r.nextRunAt ? [r.nextRunAt] : []))
  const paused = routines.filter((r) => routineState(r) === 'paused').length
  return { active: active.length, paused, next: times.length ? Math.min(...times) : null }
}
