/**
 * The body between one gesture and the next while a conversation is on. Listening: hands together,
 * head tilted, a small nod now and then and one when the person finishes. Thinking: hand at the chin,
 * eyes up. It fills the turn that random idle poses used to fill, and yields to every gesture and to
 * speech. Pure (no three.js); the offsets buffer is reused every frame.
 */
import type { ConversationPhase } from '../../lib/conversation'
import { type SpringState, springTo } from './damped-spring'
import { ARM_REST, type ArmPose } from './vrm-body-rig'
import { drift } from './vrm-organic'
import { ACTIVITY_POSES } from './vrm-poses-activity'

type Posture = Extract<ConversationPhase, 'listening' | 'thinking'>
type PoseKey = keyof ArmPose

const POSTURES: Readonly<Record<Posture, Partial<ArmPose>>> = {
  listening: { ...ACTIVITY_POSES.relaxed, chestX: 0.03, headX: 0.03, headY: 0, headZ: 0.13 },
  // Fingers under the chin with the elbow in: held for seconds, the raised elbow of the gesture hid her mouth.
  thinking: {
    ...ACTIVITY_POSES.thinking,
    rightUpperArm: 1.61,
    rightUpperArmX: -0.38,
    rightUpperArmY: -1.19,
    rightLowerArm: 2.16,
    rightLowerArmX: 0.21,
    rightLowerArmY: -0.51,
    rightHandX: 0.23,
    rightHandY: -0.77,
    rightHandZ: -0.49,
  },
}

const isPosture = (phase: ConversationPhase): phase is Posture => phase in POSTURES
const isHead = (key: PoseKey) => key.startsWith('head')

/** The head answers first, the arms settle in after it. */
const HEAD_OMEGA = 6
const ARM_OMEGA = 4.2
const GONE = 2e-3
/** A posture shorter than this never reaches the arms: a word typed and deleted is not a conversation. */
const ARMS_AFTER_SEC = 0.35
const NOD_SEC = 0.75
const NOD_GAP_SEC: readonly [number, number] = [2.8, 5.5]
const NOD = 0.09
const GOT_IT_NOD = 0.15
/** Eyes up for most of the cycle, back to the person for the rest. */
const GLANCE_CYCLE_SEC = 4.4
const GLANCE_UP_SEC = 3.2

interface Channel {
  key: PoseKey
  head: boolean
  state: SpringState
}

const channels = (): Channel[] =>
  [...new Set(Object.values(POSTURES).flatMap((pose) => Object.keys(pose) as PoseKey[]))].map((key) => ({
    key,
    head: isHead(key),
    state: { value: 0, velocity: 0 },
  }))

export class VrmConversationLayer {
  /** Offsets from `ARM_REST`. Reused; read, never keep. */
  readonly offsets = Object.fromEntries(Object.keys(ARM_REST).map((key) => [key, 0])) as unknown as ArmPose
  private readonly channels = channels()
  private current: ConversationPhase = 'idle'
  private since = 0
  private clock = 0
  private nodLeft = 0
  private nodSize = 0
  private nextNod = NOD_GAP_SEC[0]
  private armsAway = false
  /** How alive the held head is: a spring, so it neither starts nor stops in one frame. */
  private readonly life: SpringState = { value: 0, velocity: 0 }

  constructor(private readonly rand: () => number = Math.random) {}

  get phase(): ConversationPhase {
    return this.current
  }

  /** The arms are off their rest because of a posture: the captured idle arms wait. */
  get active(): boolean {
    return this.armsAway
  }

  /** What the eyes are after (`GLANCES`), or null for the person. */
  get subject(): Posture | null {
    return this.current === 'thinking' && this.since % GLANCE_CYCLE_SEC < GLANCE_UP_SEC ? 'thinking' : null
  }

  set(phase: ConversationPhase): void {
    if (phase === this.current) return
    if (this.current === 'listening' && phase !== 'speaking') this.nod(GOT_IT_NOD)
    this.current = phase
    this.since = 0
    this.nextNod = this.gap()
  }

  /** `gesturing`: something else owns the body. `handsBusy`: she holds an object, so only the head takes part. */
  advance(dt: number, gesturing: boolean, handsBusy: boolean): ArmPose {
    const step = Number.isFinite(dt) ? Math.min(Math.max(0, dt), 0.1) : 0
    this.clock += step
    this.since += step
    const pose = !gesturing && isPosture(this.current) ? POSTURES[this.current] : null
    const arms = pose && !handsBusy && this.since > ARMS_AFTER_SEC ? pose : null
    this.armsAway = false
    for (const { key, head, state } of this.channels) {
      const target = (head ? pose : arms)?.[key]
      const omega = head ? HEAD_OMEGA : ARM_OMEGA
      this.offsets[key] = springTo(state, target === undefined ? 0 : target - ARM_REST[key], omega, step)
      if (!head && Math.abs(state.value) > GONE) this.armsAway = true
    }
    this.enliven(step, pose !== null)
    return this.offsets
  }

  private enliven(step: number, held: boolean): void {
    if (held && this.current === 'listening') {
      this.nextNod -= step
      if (this.nextNod <= 0) {
        this.nextNod = this.gap()
        this.nod(NOD)
      }
    }
    this.nodLeft = Math.max(0, this.nodLeft - step)
    const dip = Math.sin((this.nodLeft / NOD_SEC) * Math.PI) ** 2 * this.nodSize
    this.offsets.headX += dip
    const life = springTo(this.life, held ? 1 : 0, ARM_OMEGA, step)
    this.offsets.headZ += drift(this.clock, 0.35, 81) * 0.05 * life
    this.offsets.headY += drift(this.clock, 0.3, 82) * 0.06 * life
  }

  private nod(size: number): void {
    if (this.nodLeft > 0) return
    this.nodLeft = NOD_SEC
    this.nodSize = size
  }

  private gap(): number {
    return NOD_GAP_SEC[0] + this.rand() * (NOD_GAP_SEC[1] - NOD_GAP_SEC[0])
  }
}
