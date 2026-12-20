import { describe, expect, it } from 'vitest'
import { publishMicLevel } from '../mic-level-bus'
import { BeatDetector, MUSIC_HOLD_MS, markMusicHeard, NO_BEAT, sampleMusicBeat } from '../music-beat'

/** Feeds the detector at 10 samples/s, like the mic-level bus; returns the beat timestamps. */
function feed(detector: BeatDetector, levels: number[], start = 0): number[] {
  return levels.flatMap((level, i) => (detector.push(level, start + i * 100) ? [start + i * 100] : []))
}

describe('BeatDetector', () => {
  it('volume constante não é batida: música baixa e fala contínua não fazem o corpo pular', () => {
    expect(feed(new BeatDetector(), Array(60).fill(0.3))).toEqual([])
  })

  it('picos regulares sobre o fundo viram batidas, alternando o lado do balanço', () => {
    const detector = new BeatDetector()
    const sides: number[] = []
    for (let i = 0; i < 60; i++) {
      if (detector.push(i % 5 === 0 ? 0.6 : 0.15, i * 100)) sides.push(detector.sample(i * 100).side)
    }
    expect(sides.length).toBeGreaterThanOrEqual(10)
    expect(sides.every((side, i) => i === 0 || side === -(sides[i - 1] ?? 0))).toBe(true)
  })

  it('silêncio abaixo do piso nunca dispara, mesmo com razão alta sobre um fundo quase zero', () => {
    const levels = Array.from({ length: 40 }, (_, i) => (i % 4 === 0 ? 0.03 : 0.001))
    expect(feed(new BeatDetector(), levels)).toEqual([])
  })

  it('o pulso decai entre batidas em vez de ficar ligado', () => {
    const detector = new BeatDetector()
    feed(detector, Array(20).fill(0.1))
    expect(detector.push(0.7, 2000)).toBe(true)
    const right = detector.sample(2000).pulse
    expect(right).toBeGreaterThan(0.3)
    expect(detector.sample(2400).pulse).toBeLessThan(right * 0.15)
  })
})

describe('markMusicHeard', () => {
  it('liga a escuta da batida só pela janela do veredito de música', () => {
    const now = performance.now()
    markMusicHeard(now)
    for (let i = 0; i < 20; i++) publishMicLevel({ level: 0.1, hearing: false })
    publishMicLevel({ level: 0.8, hearing: false })
    expect(sampleMusicBeat(performance.now()).pulse).toBeGreaterThan(0)
    expect(sampleMusicBeat(now + MUSIC_HOLD_MS + 1)).toBe(NO_BEAT)
  })
})
