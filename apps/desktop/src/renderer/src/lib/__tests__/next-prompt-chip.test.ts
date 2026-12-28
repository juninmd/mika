import { describe, expect, it } from 'vitest'
import { chipShouldShow, usableSuggestion } from '../next-prompt-chip'

describe('usableSuggestion', () => {
  it('accepts a short single-line follow-up and trims quotes/spaces', () => {
    expect(usableSuggestion('  "E no modo difícil?"  ')).toBe('E no modo difícil?')
  })
  it('drops null, [NONE], multiline and overlong payloads', () => {
    for (const raw of [null, undefined, '', '   ', '[NONE]', 'linha um\nlinha dois', 'a'.repeat(121)]) {
      expect(usableSuggestion(raw)).toBeNull()
    }
  })
})

describe('chipShouldShow', () => {
  it('shows only with a valid suggestion, empty draft and idle turn', () => {
    expect(chipShouldShow('E no modo difícil?', '', false)).toBe(true)
    expect(chipShouldShow(null, '', false)).toBe(false)
    expect(chipShouldShow('E no modo difícil?', 'oi', false)).toBe(false)
    expect(chipShouldShow('E no modo difícil?', '', true)).toBe(false)
  })
})
