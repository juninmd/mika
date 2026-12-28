import type { Translate } from '../../../../renderer/src/hooks/useI18n'
import { weekdaysOf } from './routine-draft'
import { type Routine, WEEKDAYS, type Weekday } from './routine-types'

function dayDiff(a: Date, b: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((start(a) - start(b)) / 86_400_000)
}

/** "hoje 21:54" / "amanhã 09:00" / "sex., 3 de out. 18:30" — never seconds. */
export function formatMoment(epochMs: number, now: Date, locale: string, t: Translate): string {
  const at = new Date(epochMs)
  const time = at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  const diff = dayDiff(at, now)
  if (diff === 0) return `${t('settings.scheduler.due.today')} ${time}`
  if (diff === 1) return `${t('settings.scheduler.due.tomorrow')} ${time}`
  return `${at.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

export type RoutineState = 'active' | 'paused' | 'done'

export function routineState(routine: Routine): RoutineState {
  if (routine.enabled) return 'active'
  return routine.kind === 'once' && routine.nextRunAt === null ? 'done' : 'paused'
}

/** 2024-01-01 is a Monday. */
export function weekdayLabel(day: Weekday, locale: string, weekday: 'short' | 'long' = 'short'): string {
  return new Date(2024, 0, 1 + WEEKDAYS.indexOf(day)).toLocaleDateString(locale, { weekday })
}

/** "A cada 2 h" / "Todo dia 09:30" / "seg., qua. às 09:30" / "Quando abrir Steam" / "Uma vez". */
export function describeTrigger(routine: Routine, locale: string, t: Translate): string {
  if (routine.kind === 'app') return t('settings.routines.trigger.app', { app: routine.target ?? '' })
  if (routine.kind === 'folder') return t('settings.routines.trigger.folder', { folder: routine.target ?? '' })
  if (routine.kind === 'daily') {
    const at = routine.atMinutes ?? 0
    const time = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
    if (routine.weekdays === null) return t('settings.routines.trigger.daily', { time })
    const days = weekdaysOf(routine.weekdays).map((day) => weekdayLabel(day, locale))
    return t('settings.routines.trigger.days', { days: days.join(', '), time })
  }
  if (routine.kind === 'interval') {
    const minutes = routine.intervalMinutes ?? 0
    if (minutes % 1440 === 0) return t('settings.routines.trigger.everyDays', { n: String(minutes / 1440) })
    if (minutes % 60 === 0) return t('settings.routines.trigger.everyHours', { n: String(minutes / 60) })
    return t('settings.routines.trigger.everyMinutes', { n: String(minutes) })
  }
  return t('settings.routines.trigger.once')
}
