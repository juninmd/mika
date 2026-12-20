import { describe, expect, it } from 'vitest'
import { BeatDetector, feedMusicAudio, MUSIC_HOLD_MS, markMusicHeard, NO_BEAT, sampleMusicBeat } from '../music-beat'

const CHUNK_MS = 20

/** Feeds one energy per 20 ms chunk, like the speech tap; returns the beat timestamps. */
function feed(detector: BeatDetector, energies: number[], start = 0): number[] {
  return energies.flatMap((energy, i) => (detector.push(energy, start + i * CHUNK_MS) ? [start + i * CHUNK_MS] : []))
}

/** 120 BPM: a loud chunk every 500 ms over a steady bed. */
const groove = (chunks: number) => Array.from({ length: chunks }, (_, i) => (i % 25 === 0 ? 0.2 : 0.02))

describe('BeatDetector', () => {
  it('steady energy is no beat: a sustained note or continuous speech does not make the body jump', () => {
    expect(feed(new BeatDetector(), Array(300).fill(0.05))).toEqual([])
  })

  it('peaks over the bed become beats at the music tempo, alternating the sway side', () => {
    const detector = new BeatDetector()
    const sides: number[] = []
    const beats: number[] = []
    groove(300).forEach((energy, i) => {
      if (!detector.push(energy, i * CHUNK_MS)) return
      beats.push(i * CHUNK_MS)
      sides.push(detector.sample(i * CHUNK_MS).side)
    })
    expect(beats.length).toBeGreaterThanOrEqual(10)
    expect(beats.slice(2).every((at, i) => at - (beats[i + 1] ?? 0) === 500)).toBe(true)
    expect(sides.every((side, i) => i === 0 || side === -(sides[i - 1] ?? 0))).toBe(true)
  })

  it('a quiet room never fires, even with a high ratio over a near-silent bed', () => {
    const energies = Array.from({ length: 200 }, (_, i) => (i % 25 === 0 ? 0.0015 : 0.00001))
    expect(feed(new BeatDetector(), energies)).toEqual([])
  })

  it('the pulse decays between beats instead of staying on', () => {
    const detector = new BeatDetector()
    feed(detector, Array(50).fill(0.02))
    expect(detector.push(0.3, 1000)).toBe(true)
    const peak = detector.sample(1000).pulse
    expect(peak).toBeGreaterThan(0.3)
    expect(detector.sample(1400).pulse).toBeLessThan(peak * 0.15)
    // The tail settles at rest instead of nudging the bones forever.
    expect(detector.sample(3000).pulse).toBe(0)
  })
})

describe('markMusicHeard', () => {
  const chunk = (amplitude: number) => new Float32Array(320).fill(amplitude)

  it('listens for beats only inside the music verdict window', () => {
    feedMusicAudio(chunk(0.9), 0)
    expect(sampleMusicBeat(0)).toBe(NO_BEAT)

    const now = 10_000
    markMusicHeard(now)
    for (let i = 0; i < 50; i++) feedMusicAudio(chunk(0.1), now + i * CHUNK_MS)
    feedMusicAudio(chunk(0.6), now + 1000)
    expect(sampleMusicBeat(now + 1000).pulse).toBeGreaterThan(0)
    expect(sampleMusicBeat(now + 1000, false)).toBe(NO_BEAT)
    expect(sampleMusicBeat(now + MUSIC_HOLD_MS + 1)).toBe(NO_BEAT)
  })
})
