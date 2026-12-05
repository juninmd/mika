import { describe, expect, it } from 'vitest'
import { createGameListWriter } from '../gamer-custom-games.writer'

// The props snapshot never advances inside the test, like a config prop that lags behind onSave.
describe('createGameListWriter', () => {
  it('keeps back-to-back edits when the props snapshot is stale', async () => {
    const persisted: Record<string, string>[] = []
    const writer = createGameListWriter({
      readPersisted: () => ({}),
      persist: async (next) => {
        persisted.push(next)
      },
      onError: () => {},
    })

    const first = writer.write((base) => ({ ...base, 'game-a.exe': 'Game A' }))
    const second = writer.write((base) => ({ ...base, 'game-b.exe': 'Game B' }))
    await Promise.all([first, second])

    expect(persisted.at(-1)).toEqual({ 'game-a.exe': 'Game A', 'game-b.exe': 'Game B' })
  })

  it('reports failure so the form keeps the user input', async () => {
    const writer = createGameListWriter({
      readPersisted: () => ({}),
      persist: async () => {
        throw new Error('disk full')
      },
      onError: () => {},
    })

    await expect(writer.write((base) => ({ ...base, 'x.exe': 'X' }))).resolves.toBe(false)
  })

  it('reports success when the write persisted', async () => {
    const writer = createGameListWriter({
      readPersisted: () => ({}),
      persist: async () => {},
      onError: () => {},
    })

    await expect(writer.write((base) => ({ ...base, 'x.exe': 'X' }))).resolves.toBe(true)
  })
})
