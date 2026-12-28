import { describe, expect, it } from 'vitest'
import {
  draftError,
  draftFromRoutine,
  EMPTY_DRAFT,
  splitInterval,
  triggerArgs,
  triggerChanged,
} from '../routines/routine-draft'
import type { Routine, RoutineDraft } from '../routines/routine-types'

const routine = (patch: Partial<Routine>): Routine => ({
  id: 'r',
  name: 'água',
  prompt: 'beba',
  kind: 'interval',
  intervalMinutes: 120,
  atMinutes: null,
  weekdays: null,
  target: null,
  enabled: true,
  nextRunAt: 1,
  lastRunAt: null,
  lastStatus: null,
  runCount: 0,
  createdAt: 0,
  ...patch,
})
const draft = (patch: Partial<RoutineDraft>): RoutineDraft => ({ ...EMPTY_DRAFT, name: 'a', prompt: 'b', ...patch })

describe('routine draft', () => {
  it('rejects an interval under the 5 minute floor the backend enforces', () => {
    expect(draftError(draft({ mode: 'interval', amount: '4', unit: 'minutes' }))).toBe(
      'settings.routines.error.intervalTooShort',
    )
    expect(draftError(draft({ mode: 'interval', amount: '5', unit: 'minutes' }))).toBeNull()
  })

  it('needs a time for daily and at-time, and an amount for the span modes', () => {
    expect(draftError(draft({ mode: 'daily', time: '' }))).toBe('settings.routines.error.timeRequired')
    expect(draftError(draft({ mode: 'onceIn', amount: '0' }))).toBe('settings.routines.error.amountRequired')
    expect(draftError(draft({ name: '  ' }))).toBe('settings.routines.error.nameRequired')
  })

  it('maps each mode to the tool arguments the backend resolves', () => {
    expect(triggerArgs(draft({ mode: 'daily', time: '09:30' }))).toEqual({
      kind: 'daily',
      atTime: '09:30',
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    })
    expect(triggerArgs(draft({ mode: 'app', target: ' Steam ' }))).toEqual({ kind: 'app', app: 'Steam' })
    expect(triggerArgs(draft({ mode: 'folder', target: '/x' }))).toEqual({ kind: 'folder', folder: '/x' })
    expect(triggerArgs(draft({ mode: 'onceAt', time: '18:00' }))).toEqual({ kind: 'once', atTime: '18:00' })
    expect(triggerArgs(draft({ mode: 'onceIn', amount: '3', unit: 'days' }))).toEqual({
      kind: 'once',
      amount: 3,
      unit: 'days',
    })
    expect(triggerArgs(draft({ mode: 'interval', amount: '2', unit: 'hours' }))).toEqual({
      kind: 'interval',
      amount: 2,
      unit: 'hours',
    })
  })

  // The backend counts the bits from Monday; Sunday first would run every weekday routine a day early.
  it('edits the days and the target the routine was saved with', () => {
    const weekend = routine({ kind: 'daily', atMinutes: 570, weekdays: 0b110_0000 })
    expect(draftFromRoutine(weekend).weekdays).toEqual(['sat', 'sun'])
    expect(triggerChanged({ ...draftFromRoutine(weekend), weekdays: ['sun'] }, weekend)).toBe(true)
    const steam = routine({ kind: 'app', target: 'Steam', nextRunAt: null })
    expect(triggerChanged(draftFromRoutine(steam), steam)).toBe(false)
    expect(draftError({ ...draftFromRoutine(steam), target: ' ' })).toBe('settings.routines.error.appRequired')
  })

  // `atTime` alone means "the next HH:mm": moving Friday 18:00 to 19:00 made the routine run today.
  it('keeps the day of a one-off routine when only its time changes', () => {
    const now = new Date(2026, 11, 21, 12, 0).getTime()
    const friday = new Date(2026, 11, 25, 18, 0).getTime()
    const original = routine({ kind: 'once', intervalMinutes: null, nextRunAt: friday })
    const edited = { ...draftFromRoutine(original), time: '19:00' }
    expect(triggerArgs(edited, original, now)).toEqual({
      kind: 'once',
      runAt: new Date(2026, 11, 25, 19, 0).getTime(),
    })
  })

  it('falls back to the next HH:mm when that moment already passed', () => {
    const now = new Date(2026, 11, 21, 12, 0).getTime()
    const today = new Date(2026, 11, 21, 13, 0).getTime()
    const original = routine({ kind: 'once', intervalMinutes: null, nextRunAt: today })
    const edited = { ...draftFromRoutine(original), time: '08:00' }
    expect(triggerArgs(edited, original, now)).toEqual({ kind: 'once', atTime: '08:00' })
  })

  it('shows an interval in the largest unit that divides it evenly', () => {
    expect(splitInterval(120)).toEqual({ amount: '2', unit: 'hours' })
    expect(splitInterval(2880)).toEqual({ amount: '2', unit: 'days' })
    expect(splitInterval(90)).toEqual({ amount: '90', unit: 'minutes' })
  })

  // Editing only the name must not restart a running interval (the trigger is not re-sent).
  it('flags a trigger change only when the schedule itself differs', () => {
    const original = routine({})
    expect(triggerChanged({ ...draftFromRoutine(original), name: 'novo' }, original)).toBe(false)
    expect(triggerChanged({ ...draftFromRoutine(original), amount: '3' }, original)).toBe(true)
    expect(triggerChanged({ ...draftFromRoutine(original), mode: 'daily', time: '09:00' }, original)).toBe(true)
  })
})
