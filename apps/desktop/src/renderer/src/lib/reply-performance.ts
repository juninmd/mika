import type { VTuberExpression } from '@mika/sdk/contracts'
import { type AvatarTag, avatarBeats, leadingAvatarTag } from './avatar-tags'

/** With the voice on, the pose waits this long for the audio before following the text instead. */
export const LATE_VOICE_MS = 2500
/** After her last word she keeps the face a moment; also covers the gap between two sentences. */
export const AFTERGLOW_MS = 1800
const READING_MS_PER_CHAR = 55
const MIN_BEAT_MS = 1600
const MAX_BEAT_MS = 8000

export interface ReplyStage {
  pose(tag: AvatarTag): void
  relax(): void
}

const readingMs = (text: string) => Math.min(MAX_BEAT_MS, Math.max(MIN_BEAT_MS, text.length * READING_MS_PER_CHAR))

/**
 * Plays the pose tags of a reply at the moment each sentence reaches the person: with its audio when
 * she speaks, at reading pace when she only writes. One instance per window.
 */
export class ReplyPerformance {
  private text = ''
  private shown = 0
  /** The turn is on and nothing of the reply reached the person yet. */
  private waiting = false
  private ended = true
  private voice = false
  private byText = false
  private held: AvatarTag | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /** The timer running only takes the face back: a pose that arrives late still gets in. */
  private leaving = false
  /** Her face is ours to take back. */
  private owed = false

  constructor(
    private readonly stage: ReplyStage,
    private readonly voiced: () => boolean,
  ) {}

  /** What her face goes back to when a passing reaction ends; `null` for neutral. */
  get resting(): VTuberExpression | null {
    return this.held?.expression ?? (this.waiting ? 'thinking' : null)
  }

  begin(waiting = false): void {
    this.text = ''
    this.shown = 0
    this.byText = false
    this.ended = false
    this.waiting = waiting
    this.owed = waiting || this.owed
    if (this.voice) return
    this.held = null
    this.clear()
  }

  /** The reply so far, whole: a streamed tag can arrive in two pieces. */
  read(text: string): void {
    this.text = text
    if (this.voice || (this.timer && !this.leaving) || avatarBeats(text).length <= this.shown) return
    if (this.voiced() && !this.byText) this.wait(LATE_VOICE_MS, () => this.followText())
    else this.followText()
  }

  /** The whole reply, for a turn that never streamed. */
  replied(text: string): void {
    if (!this.text) this.read(text)
    if (!this.ended) this.end()
  }

  /** No more text in this turn. */
  end(): void {
    this.ended = true
    this.waiting = false
    if (this.voice || this.timer) return
    this.leave(this.voiced() && !this.byText ? LATE_VOICE_MS : MIN_BEAT_MS)
  }

  /** The audio of a sentence began; `cue` holds the tags that open it. */
  speak(cue?: string): void {
    this.clear()
    this.voice = true
    this.waiting = false
    const tag = cue ? leadingAvatarTag(cue) : null
    if (tag && tag !== 'pending') {
      const alreadyOn = this.byText && this.held?.expression === tag.expression
      if (!alreadyOn) this.pose(tag)
    } else if (!this.held) this.relax()
    this.byText = false
  }

  /** Her voice stopped: the last word, or only the gap before the next sentence. */
  hush(): void {
    if (!this.voice) return
    this.voice = false
    this.leave(AFTERGLOW_MS)
  }

  /** Interrupted, or something else took over her face. */
  drop(): void {
    this.clear()
    this.voice = false
    this.waiting = false
    this.ended = true
    this.held = null
    this.owed = false
  }

  private followText(): void {
    this.byText = true
    const beat = avatarBeats(this.text)[this.shown]
    if (beat) {
      this.shown += 1
      this.waiting = false
      this.pose(beat.tag)
      this.wait(readingMs(beat.text), () => this.followText())
    } else if (this.ended) this.relax()
  }

  private pose(tag: AvatarTag): void {
    this.held = tag
    this.owed = true
    this.stage.pose(tag)
  }

  private relax(): void {
    this.held = null
    if (!this.owed) return
    this.owed = this.waiting
    this.stage.relax()
  }

  private leave(ms: number): void {
    this.wait(ms, () => this.relax())
    this.leaving = true
  }

  private wait(ms: number, then: () => void): void {
    this.clear()
    this.timer = setTimeout(() => {
      this.timer = null
      then()
    }, ms)
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.leaving = false
  }
}
