import type { TranslationDict } from '@mika/sdk/i18n'
import type { Routine, RoutineDraft, TimeUnit } from './routine-types'

export const MIN_INTERVAL_MINUTES = 5

export const EMPTY_DRAFT: RoutineDraft = {
  name: '',
  prompt: '',
  mode: 'interval',
  amount: '1',
  unit: 'hours',
  time: '',
}

const pad = (n: number) => String(n).padStart(2, '0')

export function toHhMm(epochMs: number): string {
  const d = new Date(epochMs)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Largest unit that divides the interval evenly, so 120 minutes edits as "2 hours". */
export function splitInterval(minutes: number): { amount: string; unit: TimeUnit } {
  if (minutes % 1440 === 0) return { amount: String(minutes / 1440), unit: 'days' }
  if (minutes % 60 === 0) return { amount: String(minutes / 60), unit: 'hours' }
  return { amount: String(minutes), unit: 'minutes' }
}

export function draftFromRoutine(routine: Routine): RoutineDraft {
  const base = { editId: routine.id, name: routine.name, prompt: routine.prompt }
  if (routine.kind === 'interval')
    return { ...EMPTY_DRAFT, ...base, mode: 'interval', ...splitInterval(routine.intervalMinutes ?? 60) }
  if (routine.kind === 'daily') {
    const at = routine.atMinutes ?? 0
    return { ...EMPTY_DRAFT, ...base, mode: 'daily', time: `${pad(Math.floor(at / 60))}:${pad(at % 60)}` }
  }
  return { ...EMPTY_DRAFT, ...base, mode: 'onceAt', time: routine.nextRunAt ? toHhMm(routine.nextRunAt) : '' }
}

const UNIT_MINUTES: Record<TimeUnit, number> = { minutes: 1, hours: 60, days: 1440 }

export function intervalMinutes(draft: RoutineDraft): number {
  return Math.floor(Number(draft.amount)) * UNIT_MINUTES[draft.unit]
}

/** The first problem with the draft as an i18n key, or null when it can be sent. */
export function draftError(draft: RoutineDraft): keyof TranslationDict | null {
  if (!draft.name.trim()) return 'settings.routines.error.nameRequired'
  if (!draft.prompt.trim()) return 'settings.routines.error.promptRequired'
  const needsTime = draft.mode === 'onceAt' || draft.mode === 'daily'
  if (needsTime && !draft.time) return 'settings.routines.error.timeRequired'
  if (needsTime) return null
  const amount = Math.floor(Number(draft.amount))
  if (!Number.isFinite(amount) || amount < 1) return 'settings.routines.error.amountRequired'
  if (draft.mode === 'interval' && intervalMinutes(draft) < MIN_INTERVAL_MINUTES)
    return 'settings.routines.error.intervalTooShort'
  return null
}

/**
 * The edited one-off keeps its own day: `atTime` alone means "the next HH:mm", so moving a routine set for
 * Friday from 18:00 to 19:00 ran it today. Null when that moment already passed.
 */
function sameDayRunAt(time: string, nextRunAt: number, now: number): number | null {
  const [hours, minutes] = time.split(':').map(Number)
  const target = new Date(nextRunAt)
  target.setHours(hours ?? 0, minutes ?? 0, 0, 0)
  return target.getTime() > now ? target.getTime() : null
}

/** Tool arguments for the trigger part only; `original` is the routine being edited. */
export function triggerArgs(draft: RoutineDraft, original?: Routine | null, now = Date.now()): Record<string, unknown> {
  const amount = Math.floor(Number(draft.amount))
  if (draft.mode === 'daily') return { kind: 'daily', atTime: draft.time }
  if (draft.mode === 'onceAt' && original?.kind === 'once' && original.nextRunAt) {
    const runAt = sameDayRunAt(draft.time, original.nextRunAt, now)
    if (runAt) return { kind: 'once', runAt }
  }
  if (draft.mode === 'onceAt') return { kind: 'once', atTime: draft.time }
  return { kind: draft.mode === 'interval' ? 'interval' : 'once', amount, unit: draft.unit }
}

/** Editing the name must not restart a running interval, so the trigger is sent only when it changed. */
export function triggerChanged(draft: RoutineDraft, original: Routine): boolean {
  const before = draftFromRoutine(original)
  if (before.mode !== draft.mode) return true
  if (draft.mode === 'interval') return intervalMinutes(before) !== intervalMinutes(draft)
  return before.time !== draft.time
}
