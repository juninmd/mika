import { type AvatarMood, MoodShift } from '../../lib/avatar-mood'
import type { ReactFn } from './live2d-animator-gestures'
import type { AnimatorState } from './live2d-animator-state'

interface MoodManner {
  headY: number
  headZ: number
  bodyZ: number
  browY: number
  browAngle: number
  /** The first one marks the turn into the mood; all of them take the place of the random idle motions. */
  reactions: readonly string[]
}

const MANNERS: Readonly<Record<Exclude<AvatarMood, 'neutral'>, MoodManner>> = {
  excited: { headY: 3, headZ: -3, bodyZ: 2, browY: 0.3, browAngle: 0, reactions: ['bounce', 'groove', 'laugh'] },
  happy: { headY: 2, headZ: 3, bodyZ: 1, browY: 0.2, browAngle: 0, reactions: ['happy', 'groove', 'wink'] },
  content: { headY: 0, headZ: 5, bodyZ: 2, browY: 0.1, browAngle: 0, reactions: ['relaxed', 'curious', 'stretch'] },
  tense: { headY: -3, headZ: -5, bodyZ: -3, browY: -0.4, browAngle: 0.5, reactions: ['pout', 'headshake', 'sigh'] },
  bored: { headY: -5, headZ: 8, bodyZ: 4, browY: -0.2, browAngle: 0.1, reactions: ['sigh', 'yawn', 'thinking'] },
  sad: { headY: -10, headZ: 4, bodyZ: -2, browY: -0.4, browAngle: -0.3, reactions: ['slump', 'sigh', 'thinking'] },
}

/** Her mood on a Live2D rig. Runs after `updateFocus`, which rewrites the head and body targets every frame. */
export class Live2DMood {
  private mood: AvatarMood = 'neutral'
  private readonly shift = new MoodShift()

  set(s: AnimatorState, mood: AvatarMood): void {
    if (!this.shift.set(mood)) return
    this.mood = mood
    if (s.currentExpression === 'neutral') this.brows(s)
  }

  update(s: AnimatorState, react: ReactFn, dt: number): void {
    const turned = this.shift.tick(dt, !s.isSpeaking && s.phase === 'idle' && s.activeAction === null)
    if (turned && turned !== 'neutral') react(MANNERS[turned].reactions[0])
    if (this.mood === 'neutral' || s.currentExpression === 'sleep') return
    const manner = MANNERS[this.mood]
    s.headY.target += manner.headY
    s.headZ.target += manner.headZ
    s.bodyZ.target += manner.bodyZ
    if (s.currentExpression === 'neutral') this.brows(s)
  }

  /** An idle motion of this mood; null for the everyday ones. */
  idleReaction(rand: number): string | null {
    if (this.mood === 'neutral') return null
    const { reactions } = MANNERS[this.mood]
    return reactions[Math.min(reactions.length - 1, Math.floor(rand * reactions.length))]
  }

  private brows(s: AnimatorState): void {
    const manner = this.mood === 'neutral' ? null : MANNERS[this.mood]
    s.browY.target = manner?.browY ?? 0
    s.browAngle.target = manner?.browAngle ?? 0
  }
}
