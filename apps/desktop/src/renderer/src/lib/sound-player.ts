import { applyOutputDevice, getConfiguredOutputDeviceId } from '../hooks/audio-playback-device'
import type { SoundId } from './emote-sounds'
import { rendererLog } from './renderer-logger'
import { SOUND_RECIPES } from './sound-recipes'
import { playRecipe } from './sound-synth'

/** Recipes are written quiet so layers can pile up; this brings a hit next to her voice at half volume. */
const MASTER_GAIN = 2.2
/** The audio device is let go this long after the last sound: an idle context still keeps it awake. */
const RELEASE_AFTER_MS = 4000

/** Plays the emotes' sounds on the output device she speaks through. */
export class SoundPlayer {
  private ctx: AudioContext | null = null
  private out: AudioNode | null = null
  private release: ReturnType<typeof setTimeout> | undefined
  private busyUntil = 0

  async play(id: SoundId, volume: number): Promise<void> {
    if (volume <= 0) return
    clearTimeout(this.release)
    try {
      const { ctx, out } = this.open()
      await applyOutputDevice(ctx, getConfiguredOutputDeviceId())
      if (ctx.state === 'suspended') await ctx.resume()
      if (ctx.state === 'closed') return
      const level = ctx.createGain()
      level.gain.value = volume * MASTER_GAIN
      level.connect(out)
      this.busyUntil = Math.max(this.busyUntil, playRecipe(ctx, level, SOUND_RECIPES[id]))
      this.releaseLater(ctx)
    } catch (error) {
      rendererLog.warn('[SoundPlayer] effect not played', { id, error })
    }
  }

  private open(): { ctx: AudioContext; out: AudioNode } {
    if (this.ctx && this.out) return { ctx: this.ctx, out: this.out }
    const ctx = new AudioContext()
    // Layers pile up on a hit: the limiter keeps the sum from clipping.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.ratio.value = 12
    limiter.attack.value = 0.002
    limiter.connect(ctx.destination)
    this.ctx = ctx
    this.out = limiter
    this.busyUntil = 0
    return { ctx, out: limiter }
  }

  private releaseLater(ctx: AudioContext): void {
    clearTimeout(this.release)
    const left = Math.max(0, this.busyUntil - ctx.currentTime) * 1000
    this.release = setTimeout(() => this.dispose(), left + RELEASE_AFTER_MS)
  }

  dispose(): void {
    clearTimeout(this.release)
    const ctx = this.ctx
    this.ctx = null
    this.out = null
    void ctx?.close().catch((error: unknown) => rendererLog.debug('[SoundPlayer] close', { error }))
  }
}
