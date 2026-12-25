import { describe, expect, it } from 'vitest'
import { assertOldReminderGone, assertToolSuccess } from '../reminder-tool'

describe('assertToolSuccess', () => {
  it('throws the tool error so a failed cancel never shows "saved" while two reminders stay scheduled', () => {
    expect(() => assertToolSuccess({ success: false, error: 'not found' }, 'fallback')).toThrow('not found')
  })

  it('falls back to the given message when the tool gives no error text', () => {
    expect(() => assertToolSuccess({ success: false }, 'fallback')).toThrow('fallback')
  })

  it('accepts success and empty results', () => {
    expect(() => assertToolSuccess({ success: true }, 'fallback')).not.toThrow()
    expect(() => assertToolSuccess(undefined, 'fallback')).not.toThrow()
  })
})

describe('assertOldReminderGone', () => {
  // The reminder fired while the form was open: every click on "save" added one more copy and showed an error.
  it('accepts a reminder that already fired, and still reports a cancel that really failed', () => {
    const fired = { success: false, error: 'Reminder not found.', errorCode: 'not_found' }
    expect(() => assertOldReminderGone(fired, 'fallback')).not.toThrow()
    const failed = { success: false, error: 'disk full', errorCode: 'unavailable' }
    expect(() => assertOldReminderGone(failed, 'fallback')).toThrow('disk full')
  })
})
