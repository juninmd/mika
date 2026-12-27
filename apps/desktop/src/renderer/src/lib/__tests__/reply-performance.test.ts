import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AFTERGLOW_MS, LATE_VOICE_MS, ReplyPerformance } from '../reply-performance'

const TWO_MOODS = '<|WAVE|> Oi, que bom te ver! <|LAUGH|> Lembrei daquela partida.'

function stage(voiced: boolean) {
  const shown: string[] = []
  const reply = new ReplyPerformance(
    { pose: ({ expression }) => shown.push(expression), relax: () => shown.push(reply.resting ?? 'neutral') },
    () => voiced,
  )
  return { shown, reply }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('with her voice on, the pose waits for the sentence to be heard', () => {
  it('strikes each pose when its audio starts and relaxes only after the last word', () => {
    const { shown, reply } = stage(true)
    reply.begin(true)
    reply.read(TWO_MOODS)
    vi.advanceTimersByTime(LATE_VOICE_MS / 2)
    expect(shown).toEqual([])
    reply.speak('<|WAVE|>')
    reply.end()
    // Far longer than the 4 s after the text at which her face used to drop while she still talked.
    vi.advanceTimersByTime(20_000)
    expect(shown).toEqual(['wave'])
    reply.hush()
    reply.speak('<|LAUGH|>')
    reply.hush()
    vi.advanceTimersByTime(AFTERGLOW_MS)
    expect(shown).toEqual(['wave', 'laugh', 'neutral'])
  })

  it('follows the text when the audio is late, without repeating the pose once it arrives', () => {
    const { shown, reply } = stage(true)
    reply.begin(true)
    reply.read('<|WAVE|> Oi!')
    vi.advanceTimersByTime(LATE_VOICE_MS)
    expect(shown).toEqual(['wave'])
    reply.speak('<|WAVE|>')
    expect(shown).toEqual(['wave'])
  })

  it('leaves the thinking face when a reply without tags is spoken', () => {
    const { shown, reply } = stage(true)
    reply.begin(true)
    expect(reply.resting).toBe('thinking')
    reply.speak()
    expect(shown).toEqual(['neutral'])
  })
})

describe('with her voice off, the poses follow the reading', () => {
  it('gives the first sentence time to be read before the second pose, then relaxes', () => {
    const { shown, reply } = stage(false)
    reply.begin(true)
    reply.read(TWO_MOODS)
    reply.end()
    expect(shown).toEqual(['wave'])
    vi.advanceTimersByTime(1700)
    expect(shown).toEqual(['wave', 'laugh'])
    vi.advanceTimersByTime(10_000)
    expect(shown).toEqual(['wave', 'laugh', 'neutral'])
  })

  it('performs a reply that never streamed even after its turn was closed', () => {
    const { shown, reply } = stage(false)
    reply.begin(true)
    reply.end()
    reply.replied('<|WAVE|> Oi!')
    expect(shown).toEqual(['wave'])
  })
})

it('an interrupted reply strikes no further pose and gives the face up', () => {
  const { shown, reply } = stage(false)
  reply.begin(true)
  reply.read(TWO_MOODS)
  reply.drop()
  vi.advanceTimersByTime(30_000)
  expect(shown).toEqual(['wave'])
  expect(reply.resting).toBeNull()
})
