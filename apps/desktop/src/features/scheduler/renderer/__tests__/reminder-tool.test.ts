import { describe, expect, it } from 'vitest'
import { assertToolSuccess } from '../reminder-tool'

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
