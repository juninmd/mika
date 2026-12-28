import { type FestiveDate, festiveDateOfEmote } from '../../../lib/festive-calendar'
import { DRESS_ON } from '../emotes/emote-junina'
import type { VrmActionClock } from '../vrm-action-clock'

/** Asked to dress up, she stays dressed for a while (s): the party does not end with the pirouette. */
const KEEP_ON = 600

/** Which date her clothes follow now: the running emote's, or the outfit she was asked to put on. */
export class FestiveCue {
  private left = 0

  advance(dt: number, action: Pick<VrmActionClock, 'name' | 'progress' | 'remaining'>): FestiveDate | null {
    this.left = Math.max(0, this.left - dt)
    const playing = action.remaining > 0
    const kept = this.left > 0 ? 'festa-junina' : null
    if (!playing) return kept
    if (action.name !== 'junina-dress') return festiveDateOfEmote(action.name) ?? kept
    if (action.progress >= DRESS_ON) this.left = KEEP_ON
    return this.left > 0 ? 'festa-junina' : null
  }
}
