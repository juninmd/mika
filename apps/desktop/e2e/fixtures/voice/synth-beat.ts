import { writeFileSync } from 'node:fs'

const RATE = 16_000
const BPM = 120

/** Seeded noise so every run hears the same snare and hats. */
function noise(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state / 2 ** 31 - 1
  }
}

function addDecaying(out: Float64Array, at: number, length: number, sample: (t: number) => number): void {
  for (let i = 0; i < length && at + i < out.length; i++) out[at + i] += sample(i / RATE)
}

/**
 * Instrumental loop (chords, arpeggio, kick, snare, hats) at 120 BPM, then a pause so each pass closes
 * one utterance. YAMNet scores it as music (mean `Music` 0.98, no `Speech`). Written as PCM16 mono 16 kHz.
 */
export function writeBeatLoop(path: string, musicSeconds = 6, pauseSeconds = 1.5): void {
  const out = new Float64Array(Math.round(RATE * (musicSeconds + pauseSeconds)))
  const musicEnd = Math.round(RATE * musicSeconds)
  const beat = 60 / BPM
  const chords = [
    [261.6, 329.6, 392.0],
    [220.0, 261.6, 329.6],
    [174.6, 220.0, 261.6],
    [196.0, 246.9, 293.7],
  ]
  const rand = noise(1)
  for (let i = 0; i < musicEnd; i++) {
    const chord = chords[Math.floor(i / (2 * RATE)) % 4] ?? []
    const t = i / RATE
    for (const f of chord) out[i] += 0.08 * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t))
  }
  for (let k = 0; k < musicSeconds / (beat / 2); k++) {
    const f = (chords[Math.floor(k / 8) % 4]?.[k % 3] ?? 220) * 2
    addDecaying(out, Math.round((k * beat * RATE) / 2), RATE * 0.2, (t) => 0.12 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 8))
    addDecaying(out, Math.round((k * beat * RATE) / 2), RATE * 0.05, (t) => 0.08 * rand() * Math.exp(-t * 80))
  }
  for (let k = 0; k < musicSeconds / beat; k++) {
    const at = Math.round(k * beat * RATE)
    addDecaying(out, at, RATE * 0.25, (t) => 0.9 * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-t * 30)) * t) * Math.exp(-t * 12))
    if (k % 2 === 1) addDecaying(out, at, RATE * 0.25, (t) => 0.35 * rand() * Math.exp(-t * 20))
  }
  out.fill(0, musicEnd)
  const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0) * 1.1
  const pcm = Buffer.alloc(out.length * 2)
  out.forEach((v, i) => pcm.writeInt16LE(Math.round((v / peak) * 32_767), i * 2))
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(RATE, 24)
  header.writeUInt32LE(RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  writeFileSync(path, Buffer.concat([header, pcm]))
}
