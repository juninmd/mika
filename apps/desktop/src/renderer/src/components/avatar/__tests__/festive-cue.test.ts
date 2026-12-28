import { describe, expect, it } from 'vitest'
import { FestiveCue } from '../costume/festive-cue'

const idle = { name: '', progress: 0, remaining: 0 }
const playing = (name: string, progress: number) => ({ name, progress, remaining: 1 })

describe('roupa que acompanha a animação', () => {
  it('ela troca de roupa no meio do giro, não no primeiro quadro', () => {
    const cue = new FestiveCue()
    expect(cue.advance(1 / 60, playing('junina-dress', 0.05))).toBeNull()
    expect(cue.advance(1 / 60, playing('junina-dress', 0.5))).toBe('festa-junina')
  })

  it('pediu para se vestir, continua vestida por um tempo e depois volta à roupa do dia', () => {
    const cue = new FestiveCue()
    cue.advance(1 / 60, playing('junina-dress', 0.9))
    expect(cue.advance(60, idle)).toBe('festa-junina')
    expect(cue.advance(60, playing('wave', 0.5))).toBe('festa-junina')
    expect(cue.advance(3600, idle)).toBeNull()
  })

  it('a quadrilha só veste enquanto dura', () => {
    const cue = new FestiveCue()
    expect(cue.advance(1 / 60, playing('quadrilha', 0.5))).toBe('festa-junina')
    expect(cue.advance(1 / 60, idle)).toBeNull()
  })
})
