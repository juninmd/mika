import type { BeatSample } from '../../../lib/music-beat'

/** Between verses the beat goes missing for a moment: this long without one means the song is over. */
const SILENCE_SEC = 4
/** Nobody waves a lightstick through a whole song: she cheers for a while and rests the arm. */
const CHEER_SEC = 14
const REST_SEC = 12

/** Decides when the song she hears gets the lightstick out. */
export class MusicCheer {
  private sinceBeat = Number.POSITIVE_INFINITY
  private song = 0

  advance(dt: number, beat: BeatSample): boolean {
    this.sinceBeat = beat.pulse > 0 ? 0 : this.sinceBeat + dt
    if (this.sinceBeat >= SILENCE_SEC) {
      this.song = 0
      return false
    }
    this.song += dt
    return this.song % (CHEER_SEC + REST_SEC) < CHEER_SEC
  }
}
