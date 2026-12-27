import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import { randomBetween } from './live2d-animator-config'
import { nodPose } from './live2d-animator-gestures'
import type { AnimatorState } from './live2d-animator-state'

const LISTEN_TILT = 9
const ASK_TILT = 8
const NOD_GAP: readonly [number, number] = [2.8, 5.5]

export function enterPhase(s: AnimatorState, phase: ConversationPhase, tone: SpeechTone): void {
  s.tone = tone
  if (phase === s.phase) return
  // The person finished: "got it".
  if (s.phase === 'listening' && phase !== 'speaking') nodPose(s)
  s.phase = phase
  s.nextNod = randomBetween(NOD_GAP[0], NOD_GAP[1])
}

/** Runs after `updateFocus`, which rewrites the targets every frame: adds the posture of the turn on top. */
export function updateConversation(s: AnimatorState, dt: number): void {
  if (s.currentExpression === 'sleep') return
  if (s.phase === 'listening') {
    s.headZ.target += LISTEN_TILT
    s.bodyX.target *= 0.5
    s.nextNod -= dt
    if (s.nextNod <= 0) {
      s.nextNod = randomBetween(NOD_GAP[0], NOD_GAP[1])
      nodPose(s)
    }
  } else if (s.phase === 'thinking') {
    s.headZ.target -= LISTEN_TILT
    s.headY.target += 6
    s.eyeX.target = 0.5
    s.eyeY.target = 0.5
  } else if (s.phase === 'speaking' && s.tone === 'question') s.headZ.target += ASK_TILT
}
