import type { VrmBodyAction } from '@mika/sdk/contracts'
import { EMOTE_SOUNDS, publishEmoteSound } from './emote-sounds'
import { publishScreenBurst, randomLanding, type ScreenBurstId } from './screen-burst'

export interface BurstCue {
  /** Progress of the emote (0..1) at which the burst hits the screen. */
  at: number
  id: ScreenBurstId
  /** Lands where her right hand is on screen instead of somewhere near the middle. */
  atHand?: boolean
}

/** What reaches the viewer's screen in each emote, and when. The 3D projectile is timed to land on the cue. */
export const EMOTE_BURSTS: Partial<Record<VrmBodyAction, readonly BurstCue[]>> = {
  'throw-tomato': [{ at: 0.56, id: 'tomato' }],
  snowball: [{ at: 0.63, id: 'snow' }],
  pie: [{ at: 0.6, id: 'cream' }],
  'water-balloon': [{ at: 0.64, id: 'water' }],
  'paint-splash': [{ at: 0.62, id: 'paint' }],
  'glass-punch': [{ at: 0.48, id: 'glass', atHand: true }],
  'energy-blast': [{ at: 0.6, id: 'energy' }],
  fireball: [{ at: 0.61, id: 'fire' }],
  'card-throw': [{ at: 0.58, id: 'cards' }],
  'confetti-cannon': [{ at: 0.42, id: 'confetti' }],
  'blow-kiss': [
    { at: 0.6, id: 'kiss' },
    { at: 0.6, id: 'hearts' },
  ],
  'open-gift': [{ at: 0.5, id: 'sparkle' }],
  'offer-rose': [{ at: 0.52, id: 'petals' }],
  'magic-wand': [{ at: 0.56, id: 'sparkle' }],
  'lightning-call': [{ at: 0.4, id: 'lightning', atHand: true }],
  'coin-flip': [{ at: 0.66, id: 'coins', atHand: true }],
  tada: [{ at: 0.32, id: 'confetti' }],
}

/** Hits and sounds for avatars without a body rig (Live2D, sprite) have no projectile to wait for: their gesture is a short bounce. */
const FLAT_EMOTE_SECONDS = 1.6

export function scheduleEmoteBursts(name: string, seconds = FLAT_EMOTE_SECONDS): () => void {
  const action = name as VrmBodyAction
  const timers = [
    ...(EMOTE_BURSTS[action] ?? []).map(({ at, id }) =>
      setTimeout(() => publishScreenBurst({ id, ...randomLanding() }), at * seconds * 1000),
    ),
    ...(EMOTE_SOUNDS[action] ?? []).map(({ at, id }) => setTimeout(() => publishEmoteSound(id), at * seconds * 1000)),
  ]
  return () => timers.forEach(clearTimeout)
}
