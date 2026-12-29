import type { VrmBodyAction } from '@mika/sdk/contracts'
import { EMOTE_SOUNDS, publishEmoteSound } from './emote-sounds'
import { GAME_BURSTS, GAME_FLAT_SCENES } from './game-cues'
import { publishScreenBurst, randomLanding, type ScreenBurstId, STICKER_EMOTES } from './screen-burst'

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
  popcorn: [{ at: 0.56, id: 'popcorn' }],
  'birthday-cake': [{ at: 0.62, id: 'confetti' }],
  watermelon: [{ at: 0.65, id: 'seeds' }],
  basketball: [{ at: 0.68, id: 'glass' }],
  'paper-plane': [{ at: 0.8, id: 'sparkle' }],
  cupid: [{ at: 0.62, id: 'hearts' }],
  'gg-sign': [{ at: 0.48, id: 'confetti' }],
  photo: [{ at: 0.355, id: 'flash' }],
  'light-sword': [{ at: 0.53, id: 'slash' }],
  'santa-gift': [{ at: 0.65, id: 'gifts' }],
  'christmas-tree': [{ at: 0.46, id: 'snowfall' }],
  fireworks: [{ at: 0.4, id: 'fireworks' }],
  countdown: [
    { at: 0.52, id: 'fireworks' },
    { at: 0.57, id: 'confetti' },
  ],
  'easter-egg': [{ at: 0.55, id: 'eggs', atHand: true }],
  'love-letter': [{ at: 0.62, id: 'hearts' }],
  carnival: [{ at: 0.63, id: 'streamers' }],
  bonfire: [{ at: 0.34, id: 'embers' }],
  pumpkin: [{ at: 0.55, id: 'bats' }],
  ghost: [{ at: 0.66, id: 'boo' }],
  d20: [{ at: 0.62, id: 'die-roll' }],
  potion: [{ at: 0.68, id: 'sparkle' }],
  brigadeiro: [{ at: 0.5, id: 'hearts' }],
  'junina-dress': [{ at: 0.33, id: 'sparkle' }],
  quadrilha: [{ at: 0.76, id: 'streamers' }],
  'bonfire-dance': [{ at: 0.42, id: 'embers' }],
  pray: [{ at: 0.68, id: 'sparkle' }],
  lipstick: [
    { at: 0.72, id: 'kiss' },
    { at: 0.74, id: 'hearts' },
  ],
  'clean-window': [{ at: 0.76, id: 'sparkle' }],
  selfie: [
    { at: 0.36, id: 'flash' },
    { at: 0.55, id: 'flash' },
    { at: 0.74, id: 'flash' },
  ],
  'phone-call': [{ at: 0.68, id: 'hearts' }],
  'pet-cat': [{ at: 0.7, id: 'hearts' }],
  ...GAME_BURSTS,
}

/** Scenery for the avatars that are a flat picture, in place of the 3D props. Starts with the emote's own sound. */
export const FLAT_EMOTE_SCENES: Partial<Record<VrmBodyAction, readonly BurstCue[]>> = {
  heart: [{ at: 0.2, id: 'hearts' }],
  senbonzakura: [{ at: 0.2, id: 'petals' }],
  'soap-bubbles': [{ at: 0.1, id: 'bubbles' }],
  sparkler: [{ at: 0.12, id: 'fizz' }],
  balloons: [{ at: 0.05, id: 'balloons' }],
  toast: [{ at: 0.2, id: 'toast' }],
  'crystal-ball': [{ at: 0.4, id: 'sparkle' }],
  juggle: [{ at: 0, id: 'juggle' }],
  'level-up': [{ at: 0.3, id: 'level-up' }],
  sing: [{ at: 0, id: 'notes' }],
  umbrella: [{ at: 0.05, id: 'rain' }],
  ...Object.fromEntries(STICKER_EMOTES.map((emote) => [emote, [{ at: 0.05, id: `sticker:${emote}` }]])),
  ...GAME_FLAT_SCENES,
}

/** Hits, scenery and sounds for avatars without a body rig (Live2D, sprite) have no projectile to wait for: their gesture is a short bounce. */
const FLAT_EMOTE_SECONDS = 1.6

export function scheduleEmoteBursts(name: string, seconds = FLAT_EMOTE_SECONDS): () => void {
  const action = name as VrmBodyAction
  const timers = [
    ...[...(EMOTE_BURSTS[action] ?? []), ...(FLAT_EMOTE_SCENES[action] ?? [])].map(({ at, id }) =>
      setTimeout(() => publishScreenBurst({ id, ...randomLanding() }), at * seconds * 1000),
    ),
    ...(EMOTE_SOUNDS[action] ?? []).map(({ at, id }) => setTimeout(() => publishEmoteSound(id), at * seconds * 1000)),
  ]
  return () => timers.forEach(clearTimeout)
}
