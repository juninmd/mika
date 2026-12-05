import { describe, expect, it } from 'vitest'
import { toggleTextClasses } from '../glass-toggle-helpers'

describe('toggleTextClasses', () => {
  it('hides only the label when hideLabel is set, keeping description and save error visible', () => {
    const classes = toggleTextClasses(true)
    expect(classes.label.split(' ')).toContain('sr-only')
    expect(classes.wrapper.split(' ')).not.toContain('sr-only')
  })

  it('keeps the label visible when hideLabel is not set', () => {
    const classes = toggleTextClasses(false)
    expect(classes.label.split(' ')).not.toContain('sr-only')
    expect(classes.wrapper.split(' ')).not.toContain('sr-only')
  })
})
