import { describe, expect, it } from 'vitest'
import { looksLikeFinishedSentence } from '../speech-sentence-end'

describe('looksLikeFinishedSentence', () => {
  it.each([
    'Qual a fraqueza do chefe do segundo andar?',
    'Me lembra de beber água às três.',
    'Valeu!',
    'What is the weakness of the second boss?',
    '今日はいい天気ですね。',
  ])('pergunta ou frase fechada por pontuação: %s', (text) => {
    expect(looksLikeFinishedSentence(text)).toBe(true)
  })

  it.each([
    'Então, eu tava pensando que...',
    'Então eu tava pensando que',
    'Eu queria saber se você pode me ajudar com',
    'Eu fui no mercado e.',
    'I was thinking that maybe we could, and.',
    'Hum…',
    '',
    '   ',
  ])('frase cortada ou sem pontuação final espera: %j', (text) => {
    expect(looksLikeFinishedSentence(text)).toBe(false)
  })
})
