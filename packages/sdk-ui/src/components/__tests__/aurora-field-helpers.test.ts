import { describe, expect, it } from 'vitest'
import { buildInputClass, buildWrapperClass, readInitial, resolveFieldHeader } from '../aurora-field-helpers'

describe('buildInputClass', () => {
  it('shows the hover border style when unfocused', () => {
    expect(buildInputClass(false)).toContain('hover:border-border-strong')
  })

  it('drops the hover style while focused', () => {
    expect(buildInputClass(true)).not.toContain('hover:border-border-strong')
  })
})

describe('readInitial', () => {
  it('reads from config via configPath in the config-bound mode', () => {
    const result = readInitial({
      label: 'x',
      config: { a: { b: 'from-config' } },
      configPath: 'a.b',
    })
    expect(result).toBe('from-config')
  })

  it('prefers the controlled value prop when onChange is provided, even with a configPath set', () => {
    const result = readInitial({
      label: 'x',
      config: { a: { b: 'from-config' } },
      configPath: 'a.b',
      value: 'controlled',
      onChange: () => {},
    })
    expect(result).toBe('controlled')
  })

  it('falls back to the plain value prop when config/configPath are absent', () => {
    expect(readInitial({ label: 'x', value: 'plain' })).toBe('plain')
  })

  it('coerces a non-string config value to string', () => {
    const result = readInitial({ label: 'x', config: { count: 7 }, configPath: 'count' })
    expect(result).toBe('7')
  })

  it('returns an empty string when nothing resolves', () => {
    expect(readInitial({ label: 'x' })).toBe('')
  })
})

describe('buildWrapperClass', () => {
  it('adds the disabled opacity modifier only when disabled', () => {
    expect(buildWrapperClass(true)).toContain('opacity-50')
    expect(buildWrapperClass(false)).not.toContain('opacity-50')
  })
})

describe('resolveFieldHeader', () => {
  it('shows the visible label and no status when idle', () => {
    expect(resolveFieldHeader({ saved: false, dirty: false })).toEqual({ labelVisible: true, status: null })
  })

  it('keeps the saved indicator when the label is hidden for screen readers only', () => {
    expect(resolveFieldHeader({ hideLabel: true, saved: true, dirty: false })).toEqual({
      labelVisible: false,
      status: 'saved',
    })
  })

  it('keeps the unsaved-change dot when the label is hidden', () => {
    expect(resolveFieldHeader({ hideLabel: true, saved: false, dirty: true })).toEqual({
      labelVisible: false,
      status: 'dirty',
    })
  })

  it('shows saved over dirty, never both', () => {
    expect(resolveFieldHeader({ saved: true, dirty: true }).status).toBe('saved')
  })
})
