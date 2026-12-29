import { readFileSync, writeFileSync } from 'node:fs'

const RATE = 16_000

/** A PCM16 mono 16 kHz recording plus a pause, for Chromium's looping fake mic: the pause closes each utterance. */
export function writeSpeechLoop(source: string, dest: string, pauseSeconds: number): void {
  const recording = readFileSync(source)
  const dataAt = recording.indexOf('data')
  const pcm = Buffer.concat([recording.subarray(dataAt + 8), Buffer.alloc(Math.round(RATE * pauseSeconds) * 2)])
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
