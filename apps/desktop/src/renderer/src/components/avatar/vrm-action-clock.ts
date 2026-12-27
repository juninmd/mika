import { BODY_ACTION_SECONDS, isVrmBodyAction } from './vrm-body-rig'
import { ACTION_EXPRESSION } from './vrm-look'

const ACTION_PULSE_SEC = 1.6
/** A pose needs this long to be read before the next sentence replaces it. */
const CUE_MIN_SEC = 0.9

export class VrmActionClock {
  preset: string | null = null
  name = ''
  remaining = 0
  duration = ACTION_PULSE_SEC
  /** Her own idea, not a request: it makes no sound and gives way to whoever asks for something. */
  spontaneous = false
  /** Asked by the sentence she is saying: the next sentence may take over. */
  cued = false

  /** `from`: seconds into the action to join it at. */
  start(name: string, spontaneous = false, from = 0): boolean {
    const preset = ACTION_EXPRESSION[name]
    if (!preset) return false
    this.preset = preset
    this.name = name
    this.spontaneous = spontaneous
    this.cued = false
    this.duration = isVrmBodyAction(name) ? BODY_ACTION_SECONDS[name] : ACTION_PULSE_SEC
    this.remaining = Math.max(0, this.duration - from)
    return true
  }

  tick(dt: number): void {
    this.remaining = Math.max(0, this.remaining - dt)
  }

  /** 0→1 through the running action; 1 once it has ended. */
  get progress(): number {
    return this.remaining > 0 ? 1 - this.remaining / this.duration : 1
  }

  get elapsed(): number {
    return this.duration - this.remaining
  }

  get pulse(): number {
    return this.remaining > 0 ? Math.sin((this.remaining / this.duration) * Math.PI) : 0
  }

  /** May a pose of her own reply come in now? What the person or a tool asked for plays to the end. */
  yieldsTo(cued: boolean): boolean {
    if (this.remaining <= 0 || this.spontaneous) return true
    return cued && this.cued && this.elapsed >= CUE_MIN_SEC
  }

  isPlaying(name: string): boolean {
    return this.name === name && this.remaining > 0
  }
}
