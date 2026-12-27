/**
 * Talking hands. People hold a hand shape for a phrase and change it when they pause; within the
 * phrase, the hand and the head tap the stressed syllables. Pure (no three.js); the offsets buffer is
 * reused every frame.
 */
import type { SpeechTone } from '../../lib/conversation'
import { type SpringState, springTo } from './damped-spring'
import { ARM_REST, type ArmPose } from './vrm-body-rig'
import { drift } from './vrm-organic'
import { SPEECH_POSES } from './vrm-poses-speech'

/** Rigidez do envelope da fala: ~0,8 s até 95%, lento o bastante para o volume cru não tremer o gesto. */
const SPEECH_OMEGA = 6

/** Intensidade do gesto da fala, por mola: entra e sai sem tranco e ignora o chiado quadro a quadro do volume. */
export class SpeechEnvelope {
  private readonly state: SpringState = { value: 0, velocity: 0 }

  advance(speaking: boolean, volume: number, dt: number): number {
    const target = speaking ? Math.min(1, Math.max(0.15, volume * 1.5)) : 0
    return Math.max(0, springTo(this.state, target, SPEECH_OMEGA, dt))
  }
}

/** Hands per tone (`SPEECH_POSES`): a question offers an open palm, an exclamation brings both hands up. */
const TONE_POSES: Readonly<Record<SpeechTone, readonly number[]>> = {
  statement: [0, 1, 2, 3, 4],
  question: [0, 4],
  exclamation: [1, 0, 4],
}
/** Said low: hands close to the body, or on the chest. */
const QUIET_POSES: readonly number[] = [3, 2]
const QUIET_BELOW = 0.8
const EXCLAIM_BEAT = 1.35
/** The tilt of who asks and waits for the answer. */
const QUESTION_TILT = 0.12
const TILT_OMEGA = 5

const HOLD_SEC: readonly [number, number] = [1.6, 3.4]
/** Past its time, a phrase still waits this long for a pause before the hands move on. */
const MAX_WAIT_SEC = 1.2
const LULL = 0.12
/** Volume jump over its recent average that counts as a stressed syllable. */
const ONSET = 0.14
const BEAT_GAP_SEC = 0.34
const BEAT_OMEGA = 13
const WRIST_OMEGA = 9
const GONE = 2e-3

/** The shoulder places the arm, the forearm and the hand trail it in. */
function omegaOf(key: keyof ArmPose): number {
  if (/Grip|Hand/.test(key)) return 4.6
  return /LowerArm/.test(key) ? 5.4 : 6.2
}

interface Channel {
  key: keyof ArmPose
  omega: number
  state: SpringState
}

const channels = (): Channel[] =>
  [...new Set(SPEECH_POSES.flatMap((pose) => Object.keys(pose) as (keyof ArmPose)[]))].map((key) => ({
    key,
    omega: omegaOf(key),
    state: { value: 0, velocity: 0 },
  }))

export class VrmSpeechGesture {
  /** Offsets from `ARM_REST`. Reused; read, never keep. */
  readonly offsets = Object.fromEntries(Object.keys(ARM_REST).map((key) => [key, 0])) as unknown as ArmPose
  private readonly channels = channels()
  private readonly envelope = new SpeechEnvelope()
  private readonly beat: SpringState = { value: 0, velocity: 0 }
  private readonly wrist: SpringState = { value: 0, velocity: 0 }
  private pose: Partial<ArmPose> | null = null
  private poseIndex = -1
  private holdLeft = 0
  private sinceBeat = 0
  private average = 0
  private clock = 0
  private live = false
  private tone: SpeechTone = 'statement'
  private energy = 1
  private readonly tilt: SpringState = { value: 0, velocity: 0 }

  constructor(private readonly rand: () => number = Math.random) {}

  /** Hands still away from rest because of speech: the captured idle arms wait. */
  get active(): boolean {
    return this.live
  }

  /** How the sentence is said: its tone, and the energy of the mood (1 = neutral). A new tone is a new phrase. */
  setManner(tone: SpeechTone, energy: number): void {
    if (tone !== this.tone || energy < QUIET_BELOW !== this.energy < QUIET_BELOW) this.pose = null
    this.tone = tone
    this.energy = energy
  }

  /** `yielding`: a gesture owns the arms, so the talking hands step back. */
  advance(dt: number, speaking: boolean, volume: number, yielding: boolean): ArmPose {
    const step = Number.isFinite(dt) ? Math.min(Math.max(0, dt), 0.1) : 0
    const loud = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0
    const talking = speaking && !yielding
    this.clock += step
    const level = this.envelope.advance(talking, loud, step)
    this.phrase(step, talking, loud)
    this.stress(step, talking, loud, level)
    springTo(this.tilt, talking && this.tone === 'question' ? QUESTION_TILT : 0, TILT_OMEGA, step)
    this.write(step, level)
    return this.offsets
  }

  private phrase(step: number, talking: boolean, loud: number): void {
    if (!talking) {
      this.pose = null
      this.holdLeft = 0
      return
    }
    this.holdLeft -= step
    const paused = loud < LULL && this.holdLeft <= 0
    if (!paused && this.pose && this.holdLeft > -MAX_WAIT_SEC) return
    // Never the same shape twice in a row.
    const pool = this.energy < QUIET_BELOW ? QUIET_POSES : TONE_POSES[this.tone]
    const others = pool.filter((index) => index !== this.poseIndex)
    this.poseIndex = others[Math.floor(this.rand() * others.length * 0.999)]
    this.pose = SPEECH_POSES[this.poseIndex]
    this.holdLeft = HOLD_SEC[0] + this.rand() * (HOLD_SEC[1] - HOLD_SEC[0])
  }

  private stress(step: number, talking: boolean, loud: number, level: number): void {
    this.sinceBeat += step
    const onset = loud - this.average > ONSET
    this.average += (loud - this.average) * (1 - Math.exp(-step * 5))
    if (talking && onset && this.sinceBeat > BEAT_GAP_SEC) {
      this.sinceBeat = 0
      // A kick on a critically damped spring peaks at velocity / (omega * e), then falls back.
      const force = this.energy * (this.tone === 'exclamation' ? EXCLAIM_BEAT : 1)
      this.beat.velocity += force * (0.6 + this.rand() * 0.4) * (0.5 + level * 0.5) * BEAT_OMEGA * Math.E
    }
    springTo(this.beat, 0, BEAT_OMEGA, step)
    springTo(this.wrist, this.beat.value, WRIST_OMEGA, step)
  }

  private write(step: number, level: number): void {
    const o = this.offsets
    let reach = level
    for (const { key, omega, state } of this.channels) {
      const target = this.pose?.[key]
      springTo(state, target === undefined ? 0 : target - ARM_REST[key], omega, step)
      reach = Math.max(reach, Math.abs(state.value))
      o[key] = state.value
    }
    this.live = reach > GONE
    this.addStress(o, level)
  }

  /** Only a raised hand beats: `up` is how far each forearm has folded. */
  private addStress(o: ArmPose, level: number): void {
    const left = Math.min(1, Math.max(0, -o.leftLowerArmY))
    const right = Math.min(1, Math.max(0, o.rightLowerArmY))
    const { value: beat } = this.beat
    const { value: wrist } = this.wrist
    o.leftLowerArmY += beat * 0.16 * left
    o.rightLowerArmY -= beat * 0.16 * right
    o.leftHandX += wrist * 0.22 * left
    o.rightHandX += wrist * 0.22 * right
    o.headX = beat * 0.05
    o.headZ = drift(this.clock, 0.55, 71) * 0.07 * level + this.tilt.value
    o.headY = drift(this.clock, 0.5, 72) * 0.06 * level
    o.spineY += drift(this.clock, 0.4, 73) * 0.05 * level
    o.chestX = beat * 0.012
  }
}
