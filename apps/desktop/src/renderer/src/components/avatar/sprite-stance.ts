import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import { type SpringState, springTo } from './damped-spring'
import type { SpriteFrame } from './sprite-engine'

const OMEGA = 5
const LISTEN_TILT = 2.6
const THINK_TILT = -2.2
const ASK_TILT = 2
/** Two small dips, then she just listens for a while. */
const NOD_CYCLE_SEC = 4.2
const NOD_SEC = 0.9

/** Conversation posture of a single-image avatar: she leans in and nods to listen, leans away to think. */
export class SpriteStance {
  private readonly tilt: SpringState = { value: 0, velocity: 0 }
  private phase: ConversationPhase = 'idle'
  private tone: SpeechTone = 'statement'
  private since = 0
  private last: number | null = null

  set(phase: ConversationPhase, tone: SpeechTone): void {
    if (phase !== this.phase) this.since = 0
    this.phase = phase
    this.tone = tone
  }

  apply(f: SpriteFrame, nowMs: number): void {
    const dt = this.last === null ? 0 : Math.min(0.1, Math.max(0, (nowMs - this.last) / 1000))
    this.last = nowMs
    this.since += dt
    f.rotate += springTo(this.tilt, this.lean, OMEGA, dt)
    f.y += this.nod
  }

  private get nod(): number {
    if (this.phase !== 'listening' || this.since < NOD_CYCLE_SEC) return 0
    const beat = this.since % NOD_CYCLE_SEC
    return beat < NOD_SEC ? Math.sin((beat / NOD_SEC) * Math.PI * 2) ** 2 * 4 : 0
  }

  private get lean(): number {
    if (this.phase === 'listening') return LISTEN_TILT
    if (this.phase === 'thinking') return THINK_TILT
    return this.phase === 'speaking' && this.tone === 'question' ? ASK_TILT : 0
  }
}
