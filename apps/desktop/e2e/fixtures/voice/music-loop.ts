import { join } from 'node:path'
import { writeSpeechLoop } from './speech-loop'

/** A sung chorus the music gate drops (`music/README.md`, CC BY), PCM16 mono 16 kHz. */
export const CHORUS_WAV = join(__dirname, 'music', 'refrao-yeah-en.wav')

/**
 * The chorus plus a pause, for Chromium's looping fake mic: each pass closes one utterance, so the
 * STT judges it (an endless song would keep one utterance open up to the 45 s ceiling).
 */
export function writeMusicLoop(dest: string, pauseSeconds = 8): void {
  writeSpeechLoop(CHORUS_WAV, dest, pauseSeconds)
}
