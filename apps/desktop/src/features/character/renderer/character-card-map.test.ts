import { describe, expect, it } from 'vitest'
import { cardFieldWrites } from './character-card-map'

const base = { name: 'Ana', persona: '', greeting: '', examples: '', systemPrompt: '', tags: [] }

describe('cardFieldWrites', () => {
  it('writes only the fields the card carries, so an empty card cannot blank the current persona', () => {
    expect(cardFieldWrites(base)).toEqual([['character.name', 'Ana']])
  })

  it('folds greeting and style examples into custom instructions after the system prompt', () => {
    const writes = cardFieldWrites({
      ...base,
      persona: 'Calma.',
      systemPrompt: 'Seja breve.',
      greeting: 'Oi!',
      examples: 'A: oi',
    })
    expect(writes).toEqual([
      ['character.name', 'Ana'],
      ['character.personality', 'Calma.'],
      ['character.customInstructions', 'Seja breve.\n\nPrimeira fala: Oi!\n\nExemplos de estilo:\nA: oi'],
    ])
  })
})
