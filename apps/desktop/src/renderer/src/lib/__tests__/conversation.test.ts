import { describe, expect, it } from 'vitest'
import { conversationPhase, speechTone } from '../conversation'

describe('who has the floor', () => {
  const quiet = { appStatus: 'idle', speaking: false, pondering: false, addressed: false } as const

  it('her voice wins over noise in the mic, and a reply already on her face ends the thinking', () => {
    expect(conversationPhase({ ...quiet, speaking: true, addressed: true })).toBe('speaking')
    expect(conversationPhase({ ...quiet, appStatus: 'thinking', pondering: true })).toBe('thinking')
    expect(conversationPhase({ ...quiet, appStatus: 'thinking' })).toBe('idle')
    expect(conversationPhase({ ...quiet, addressed: true })).toBe('listening')
  })
})

describe('tone of the sentence', () => {
  it.each([
    ['Bora mais uma?', 'question'],
    ['Sério?!', 'question'],
    ['もう一回？', 'question'],
    ['"Ganhamos!"', 'exclamation'],
    ['Fica pra amanhã.', 'statement'],
    [undefined, 'statement'],
  ])('%s → %s', (text, tone) => expect(speechTone(text)).toBe(tone))
})
