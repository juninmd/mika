import type { GameAction } from '@mika/sdk/contracts'

/**
 * Hits on the "glass" of her window: an emote that reaches the viewer (a tomato, a punch, a kiss) publishes
 * a burst here and `ScreenBurstOverlay` paints it over the whole window, whatever avatar is on stage.
 */
export const SCREEN_BURSTS = [
  'tomato',
  'cream',
  'snow',
  'water',
  'paint',
  'glass',
  'energy',
  'fire',
  'lightning',
  'cards',
  'confetti',
  'kiss',
  'hearts',
  'sparkle',
  'petals',
  'coins',
  'popcorn',
  'seeds',
  'flash',
  'slash',
  'gifts',
  'snowfall',
  'fireworks',
  'streamers',
  'eggs',
  'bats',
  'boo',
  'die-roll',
  'count',
  'year',
  'headline',
  'finale',
] as const

/** Scene objects for avatars that are a flat picture: on the 3D ones the prop itself is on stage. */
export const FLAT_SCENES = [
  'bubbles',
  'balloons',
  'rain',
  'notes',
  'level-up',
  'juggle',
  'toast',
  'fizz',
  'embers',
] as const

/** Emotes whose object is painted once in 2D for those same avatars. */
export const STICKER_EMOTES = [
  'ramen',
  'ice-cream',
  'popcorn',
  'birthday-cake',
  'hot-cocoa',
  'boba',
  'watermelon',
  'pizza',
  'gaming',
  'basketball',
  'yo-yo',
  'paper-plane',
  'cupid',
  'magic-cube',
  'pom-poms',
  'gg-sign',
  'photo',
  'light-sword',
  'maracas',
  'folding-fan',
  'sky-lantern',
  'butterfly',
  'plush-hug',
  'grow-flower',
  'santa-gift',
  'christmas-tree',
  'fireworks',
  'countdown',
  'easter-egg',
  'egg-hunt',
  'love-letter',
  'chocolate-box',
  'carnival',
  'tambourine',
  'fishing-game',
  'bonfire',
  'pumpkin',
  'ghost',
  'd20',
  'potion',
  'alarm-clock',
  'shower',
  'brush-teeth',
  'comb-hair',
  'hair-dryer',
  'lipstick',
  'perfume',
  'toaster',
  'sweep',
  'vacuum',
  'wash-dishes',
  'ironing',
  'hang-laundry',
  'clean-window',
  'pancake',
  'chop-veggies',
  'order-delivery',
  'hail-taxi',
  'drive-car',
  'bus-ride',
  'shopping-bags',
  'selfie',
  'phone-call',
  'fighter-jet',
  'tummy-ache',
  'sneeze',
  'drink-water',
  'dumbbells',
  'jump-rope',
  'painting',
  'pet-cat',
  'knitting',
  'feel-cold',
  'feel-hot',
  'gale',
  'snow-day',
  'wake-up',
  'nap',
  'bedtime',
  'water-glass',
  'study',
  'open-fridge',
  'coxinha',
  'pastel',
  'sugarcane-juice',
  'pamonha',
  'brigadeiro',
  'cheese-bread',
  'chimarrao',
  'cafezinho',
  'junina-dress',
  'quadrilha',
  'bonfire-dance',
  'pray',
  'dentist-fear',
  'football',
  'kite',
  'berimbau',
] as const
export type StickerEmote = (typeof STICKER_EMOTES)[number] | GameAction
type StickerId = `sticker:${StickerEmote}`

export type ScreenHitId = (typeof SCREEN_BURSTS)[number]
export type ScreenBurstId = ScreenHitId | (typeof FLAT_SCENES)[number] | StickerId

const HITS: ReadonlySet<string> = new Set(SCREEN_BURSTS)
export const isScreenHit = (id: ScreenBurstId): id is ScreenHitId => HITS.has(id)

export interface ScreenBurst {
  id: ScreenBurstId
  /** Where it lands, as a share of the window (0..1 from the top left). */
  x: number
  y: number
  /** Decoration nobody asked for just now: it makes no sound. */
  silent?: boolean
  /** Painted behind her, on the backdrop, instead of on the glass. */
  behind?: boolean
  /** What the numerals and the greeting say. */
  text?: string
}

type Listener = (burst: ScreenBurst) => void
const listeners = new Set<Listener>()

export function publishScreenBurst(burst: ScreenBurst): void {
  for (const listener of listeners) listener(burst)
}

export function subscribeScreenBurst(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A point near the middle of the window, never twice the same. */
export function randomLanding(rand: () => number = Math.random): { x: number; y: number } {
  return { x: 0.36 + rand() * 0.28, y: 0.3 + rand() * 0.2 }
}
