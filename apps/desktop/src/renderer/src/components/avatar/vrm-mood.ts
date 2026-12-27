/**
 * How each mood sits on her between one gesture and the next: the resting face, the way she carries
 * herself, what she does by herself and how lively her hands are. The expression of a sentence always
 * wins over it. Pure (no three.js); the offsets buffer is reused every frame.
 */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { AvatarMood } from '../../lib/avatar-mood'
import { type SpringState, springTo } from './damped-spring'
import { ARM_REST, type ArmPose } from './vrm-body-rig'
import type { IdleState } from './vrm-idle-state-poses'

type PoseKey = keyof ArmPose

interface MoodManner {
  /** Face preset and weight at rest: happy and relaxed under 0.5, or they close her eyes. */
  face: readonly [preset: string, weight: number] | null
  /** Weight of `blink` her eyelids rest at; 0 where absent. */
  lids?: number
  /** Offsets of trunk, head and shoulders; the arms stay with the captured idle. */
  posture: Partial<ArmPose>
  /** What she does on the turn into this mood. */
  shift: VrmBodyAction | null
  /** Idle whims; empty for the everyday pool. */
  whims: readonly VrmBodyAction[]
  /** Time between whims: above 1 she moves less. */
  pace: number
  /** Odds of the held idle poses; 1 where absent. */
  states: Partial<Record<IdleState, number>>
  /** Of the talking hands, when the sentence brings no emotion of its own (`speechEnergy`). */
  energy: number
}

export const MOOD_MANNERS: Readonly<Record<AvatarMood, MoodManner>> = {
  neutral: { face: null, posture: {}, shift: null, whims: [], pace: 1, states: {}, energy: 1 },
  excited: {
    face: ['happy', 0.4],
    posture: { chestX: -0.05, headX: -0.04, headZ: -0.04 },
    shift: 'bounce',
    whims: ['groove', 'bounce', 'curious', 'butterfly', 'fist-pump', 'smug', 'stretch'],
    pace: 0.7,
    states: { 'humming-sway': 2.5, 'heel-rock': 2.5, 'arms-crossed': 0.2, 'check-phone': 0.3, 'check-nails': 0.3 },
    energy: 1.2,
  },
  happy: {
    face: ['happy', 0.3],
    posture: { chestX: -0.03, headX: -0.02, headZ: 0.03 },
    shift: 'groove',
    whims: ['butterfly', 'plush-hug', 'curious', 'groove', 'hot-cocoa', 'stretch', 'smug', 'relaxed'],
    pace: 0.85,
    states: { 'humming-sway': 2, 'hands-behind-back': 1.5, 'arms-crossed': 0.3, 'check-phone': 0.5 },
    energy: 1.1,
  },
  content: {
    face: ['relaxed', 0.48],
    posture: { headZ: 0.05, headX: 0.01, leftShoulder: -0.03, rightShoulder: -0.03 },
    shift: 'relaxed',
    whims: ['relaxed', 'hot-cocoa', 'butterfly', 'plush-hug', 'drink', 'stretch'],
    pace: 1.2,
    states: { 'hands-behind-back': 2, 'humming-sway': 1.5, 'lean-side': 1.3, 'arms-crossed': 0.4 },
    energy: 0.9,
  },
  tense: {
    face: ['angry', 0.8],
    posture: { chestX: -0.02, headX: 0.04, headZ: -0.06, leftShoulder: 0.07, rightShoulder: 0.07 },
    shift: 'pout',
    whims: ['pout', 'sigh', 'shrug', 'headshake', 'facepalm'],
    pace: 0.8,
    states: { 'arms-crossed': 3.5, 'hand-on-hip': 2, 'humming-sway': 0, 'heel-rock': 0.3, 'hands-behind-back': 0.4 },
    energy: 1.2,
  },
  bored: {
    face: null,
    lids: 0.36,
    posture: { chestX: 0.06, headX: 0.05, headZ: 0.1, leftShoulder: -0.04, rightShoulder: -0.04 },
    shift: 'sigh',
    whims: ['sigh', 'yawn', 'stretch', 'shrug', 'thinking', 'drink'],
    pace: 1.1,
    states: { 'check-phone': 3, 'check-nails': 3, 'lean-side': 2, 'humming-sway': 0.2, 'hands-behind-back': 0.5 },
    energy: 0.75,
  },
  sad: {
    face: ['sad', 0.75],
    lids: 0.12,
    posture: { chestX: 0.1, headX: 0.12, headZ: 0.04, leftShoulder: -0.06, rightShoulder: -0.06 },
    shift: 'slump',
    whims: ['sigh', 'slump', 'plush-hug', 'hot-cocoa', 'thinking'],
    pace: 1.5,
    states: { 'lean-side': 1.5, 'arms-crossed': 0.5, 'hand-on-hip': 0, 'humming-sway': 0, 'heel-rock': 0 },
    energy: 0.65,
  },
}

/** Moods settle over ~2 s: a change of heart is not a change of pose. */
const MOOD_OMEGA = 2.4
/** Share of the posture left under a gesture, which already carries its own trunk and head. */
const UNDER_GESTURE = 0.35

const CHANNELS = [...new Set(Object.values(MOOD_MANNERS).flatMap(({ posture }) => Object.keys(posture) as PoseKey[]))]

export class VrmMoodLayer {
  /** Offsets to add to the pose. Reused; read, never keep. */
  readonly offsets = Object.fromEntries(Object.keys(ARM_REST).map((key) => [key, 0])) as unknown as ArmPose
  private readonly springs = CHANNELS.map((key) => ({ key, state: { value: 0, velocity: 0 } as SpringState }))
  private posture: Partial<ArmPose> = {}

  set(mood: AvatarMood): void {
    this.posture = MOOD_MANNERS[mood].posture
  }

  advance(dt: number, gesturing: boolean): ArmPose {
    const step = Number.isFinite(dt) ? Math.min(Math.max(0, dt), 0.1) : 0
    const share = gesturing ? UNDER_GESTURE : 1
    for (const { key, state } of this.springs) {
      this.offsets[key] = springTo(state, (this.posture[key] ?? 0) * share, MOOD_OMEGA, step)
    }
    return this.offsets
  }
}
