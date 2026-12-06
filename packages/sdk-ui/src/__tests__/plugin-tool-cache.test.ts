import { describe, expect, it, vi } from 'vitest'
import { runToolCall, stableArgsKey } from '../index'

describe('stableArgsKey', () => {
  it('ignores top-level key order', () => {
    expect(stableArgsKey({ provider: 'ollama', model: 'x' })).toBe(stableArgsKey({ model: 'x', provider: 'ollama' }))
  })

  it('ignores nested object key order', () => {
    const first = { model: 'x', options: { temperature: 0.2, topP: 0.9 } }
    const second = { options: { topP: 0.9, temperature: 0.2 }, model: 'x' }
    expect(stableArgsKey(first)).toBe(stableArgsKey(second))
  })

  it('still distinguishes array order', () => {
    expect(stableArgsKey({ items: [1, 2, 3] })).not.toBe(stableArgsKey({ items: [3, 2, 1] }))
  })

  it('keys primitives and nested arrays deterministically', () => {
    expect(stableArgsKey({ a: 1, b: 'two', c: true, d: null })).toBe(
      stableArgsKey({ d: null, c: true, b: 'two', a: 1 }),
    )
    expect(stableArgsKey({ a: [[1, 2], [3]] })).toBe(stableArgsKey({ a: [[1, 2], [3]] }))
    expect(stableArgsKey({ a: [[1, 2], [3]] })).not.toBe(stableArgsKey({ a: [[3], [1, 2]] }))
  })

  it('does not throw on circular input and still returns a string', () => {
    const circular: Record<string, unknown> = { provider: 'ollama' }
    circular.self = circular
    expect(() => stableArgsKey(circular)).not.toThrow()
    expect(typeof stableArgsKey(circular)).toBe('string')
    expect(stableArgsKey(circular)).toBe(stableArgsKey(circular))
  })
})

describe('runToolCall', () => {
  it('dedupes in-flight calls whose args differ only in key order', async () => {
    const executeTool = vi.fn(async () => ({ success: true, data: 'ok' }))
    const first = runToolCall('demo', { provider: 'ollama', model: 'x' }, executeTool)
    const second = runToolCall('demo', { model: 'x', provider: 'ollama' }, executeTool)

    expect(second.requestKey).toBe(first.requestKey)
    expect(executeTool).toHaveBeenCalledOnce()
    await Promise.all([first.pending, second.pending])
  })
})
