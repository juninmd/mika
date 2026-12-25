import { describe, expect, it } from 'vitest'
import { decideWake } from './wake-word'

const base = { word: 'Mika', engagedAt: null as number | null, now: 100_000, windowMs: 30_000 }

describe('decideWake', () => {
  it('drops speech that never addressed her, so room conversation never reaches the model', () => {
    expect(decideWake({ ...base, text: 'amanhã eu vou ao mercado' })).toEqual({ action: 'drop' })
  })

  it('strips the greeting and name at the start and sends the request', () => {
    expect(decideWake({ ...base, text: 'Ei, Mika! Abre o jogo.' })).toEqual({ action: 'send', text: 'Abre o jogo.' })
  })

  it('ignores accents and case in both the spoken text and the configured word', () => {
    expect(decideWake({ ...base, word: 'Mícá', text: 'hey mica, que horas são?' })).toEqual({
      action: 'send',
      text: 'que horas são?',
    })
  })

  it('only the wake phrase opens the conversation window without sending anything', () => {
    expect(decideWake({ ...base, text: 'Ei Mika' })).toEqual({ action: 'wake' })
  })

  it('keeps the whole sentence when the name comes at the end', () => {
    expect(decideWake({ ...base, text: 'abre o jogo, Mika' })).toEqual({ action: 'send', text: 'abre o jogo, Mika' })
  })

  it('accepts follow-ups inside the window and drops them once it has expired', () => {
    const text = 'e o clima amanhã?'
    expect(decideWake({ ...base, text, engagedAt: 80_000 })).toEqual({ action: 'send', text })
    expect(decideWake({ ...base, text, engagedAt: 60_000 })).toEqual({ action: 'drop' })
  })

  it('does not wake on a word that merely contains the name', () => {
    expect(decideWake({ ...base, text: 'comprei mikado e amikable' })).toEqual({ action: 'drop' })
  })

  // Each transcript word was compared with the WHOLE configured name, so none of these ever matched and
  // she never answered.
  it.each([
    ['Mika-chan', 'Ei Mika-chan, que horas são?'],
    ['Mika-chan', 'mikachan que horas são?'],
    ['Mika Suave', 'Oi, Mika Suave! Que horas são?'],
    ['Ei Mika', 'Ei Mika, que horas são?'],
    ['Ei Mika', 'Mika, que horas são?'],
  ])('answers to the name "%s" when hearing "%s"', (word, text) => {
    const decision = decideWake({ ...base, word, text })
    expect(decision).toMatchObject({ action: 'send' })
    expect((decision as { text: string }).text.toLowerCase()).toBe('que horas são?')
  })

  it('a longer name is not woken by half of it', () => {
    expect(decideWake({ ...base, word: 'Mika Suave', text: 'Mika, que horas são?' })).toEqual({ action: 'drop' })
  })

  it('finds the name in languages written without spaces', () => {
    expect(decideWake({ ...base, word: 'ミカ', text: 'ミカ今何時ですか' })).toEqual({
      action: 'send',
      text: '今何時ですか',
    })
    expect(decideWake({ ...base, word: 'ミカ', text: '今何時ですかミカ' })).toEqual({
      action: 'send',
      text: '今何時ですかミカ',
    })
    expect(decideWake({ ...base, word: 'ミカ', text: 'ミカ' })).toEqual({ action: 'wake' })
  })

  it('an empty wake word never matches anything', () => {
    expect(decideWake({ ...base, word: '  ', text: 'ei mika' })).toEqual({ action: 'drop' })
  })
})
