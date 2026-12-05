import { describe, expect, it } from 'vitest'
import { clampSliderValue } from '../glass-slider-helpers'

describe('clampSliderValue', () => {
  it('keeps a value that is already inside the range', () => {
    expect(clampSliderValue(1024, 256, 4096)).toBe(1024)
  })

  it('raises a value below min to min, so the thumb and label agree with the range', () => {
    // llm.maxTokens below the 256 floor: the label must not show 100 while the thumb sits at 256.
    expect(clampSliderValue(100, 256, 4096)).toBe(256)
  })

  it('lowers a value above max to max', () => {
    expect(clampSliderValue(5000, 2048, 4096)).toBe(4096)
  })

  it('accepts the bounds themselves', () => {
    expect(clampSliderValue(256, 256, 4096)).toBe(256)
    expect(clampSliderValue(4096, 256, 4096)).toBe(4096)
  })

  it('keeps fractional steps inside the range', () => {
    expect(clampSliderValue(0.75, 0, 2)).toBe(0.75)
  })

  it('falls back to min for NaN instead of producing a NaN thumb position', () => {
    expect(clampSliderValue(Number.NaN, 1, 50)).toBe(1)
  })
})
