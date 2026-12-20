import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RATE = 16_000
/** A sung chorus the music gate drops (`music/README.md`, CC BY), PCM16 mono 16 kHz. */
export const CHORUS_WAV = join(__dirname, 'music', 'refrao-yeah-en.wav')

/**
 * The chorus plus a pause, for Chromium's looping fake mic: each pass closes one utterance, so the
 * STT judges it (an endless song would keep one utterance open up to the 45 s ceiling).
 */
export function writeMusicLoop(dest: string, pauseSeconds = 8): void {
  const source = readFileSync(CHORUS_WAV)
  const dataAt = source.indexOf('data')
  const pcm = Buffer.concat([source.subarray(dataAt + 8), Buffer.alloc(Math.round(RATE * pauseSeconds) * 2)])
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
  writeFileSync(dest, Buffer.concat([header, pcm]))
}
