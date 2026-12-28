import { StatusPill } from '@mika/sdk-ui/settings'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { routineApi } from './routine-api'
import { formatMoment } from './routine-format'
import type { RoutineRun } from './routine-types'

export function RoutineHistory({ routineId, refreshKey }: { routineId: string; refreshKey: number }) {
  const { t, locale } = useI18n()
  const [runs, setRuns] = useState<RoutineRun[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    routineApi
      .history(routineId, t('settings.routines.error.history'))
      .then(setRuns)
      .catch(() => setFailed(true))
    void refreshKey
  }, [routineId, refreshKey, t])

  if (failed)
    return (
      <p role="alert" className="text-caption text-warn">
        {t('settings.routines.error.history')}
      </p>
    )
  if (!runs) return <p className="text-caption text-text-muted animate-pulse">{t('settings.routines.loading')}</p>
  if (runs.length === 0) return <p className="text-caption text-text-muted">{t('settings.routines.history.empty')}</p>
  return (
    <ul aria-label={t('settings.routines.history.title')} className="mm-stagger space-y-1.5">
      {runs.map((run) => (
        <li key={run.id} className="rounded-lg border border-border-subtle bg-surface-raise/30 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-2 text-caption text-text-muted">
            <span className="font-semibold text-text-main">{formatMoment(run.ranAt, new Date(), locale, t)}</span>
            <StatusPill
              variant={run.status === 'ok' ? 'ok' : run.status === 'quiet' ? 'neutral' : 'warn'}
              label={t(`settings.routines.run.${run.status}`)}
            />
            <span>{t(`settings.routines.origin.${run.origin}`)}</span>
          </div>
          {run.detail && <p className="mt-1 text-caption leading-relaxed text-text-subtle">{run.detail}</p>}
        </li>
      ))}
    </ul>
  )
}
