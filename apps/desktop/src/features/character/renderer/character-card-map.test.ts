import { describe, expect, it } from 'vitest'
import type { CharacterCardPreview } from '../../../shared/electron-api-types'
import { cardFieldWrites } from './character-card-map'

const base: CharacterCardPreview = {
  name: 'Ana',
  persona: '',
  greetings: [],
  examples: '',
  systemPrompt: '',
  finalReminder: '',
  creatorNotes: '',
  tags: [],
  notes: [],
  skippedNotes: 0,
  cut: [],
  needsUserName: false,
}

describe('cardFieldWrites', () => {
  it('writes only what the card carries, and clears the reminder of the previous character', () => {
    expect(cardFieldWrites(base, '')).toEqual([
      ['character.name', 'Ana'],
      ['character.finalReminder', ''],
    ])
  })

  it('folds the chosen greeting and the style examples into custom instructions after the system prompt', () => {
    const card = {
      ...base,
      persona: 'Calma.',
      systemPrompt: 'Seja breve.',
      examples: 'A: oi',
      finalReminder: 'Sem gíria.',
    }
    expect(cardFieldWrites({ ...card, greetings: ['Oi!', 'Voltou?'] }, 'Voltou?')).toEqual([
      ['character.name', 'Ana'],
      ['character.personality', 'Calma.'],
      ['character.customInstructions', 'Seja breve.\n\nPrimeira fala: Voltou?\n\nExemplos de estilo:\nA: oi'],
      ['character.finalReminder', 'Sem gíria.'],
    ])
  })
})
