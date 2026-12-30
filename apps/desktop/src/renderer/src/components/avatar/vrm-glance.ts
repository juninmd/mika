/**
 * Where the eyes go when it is not at the person: down at the book, up while thinking, away when shy
 * or while searching for a word. Eyes glued to the viewer through every gesture are a doll's.
 */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import { type SpringState, springTo } from './damped-spring'
import type { IdleState } from './vrm-idle-states'

/** Metres on the look target's plane, about 2 m away. */
interface Glance {
  x: number
  y: number
}

const AT_PERSON: Glance = { x: 0, y: 0 }
const DOWN: Glance = { x: 0, y: -0.6 }

/** Subject of the glance while she works at the coding desk. */
export const AT_LAPTOP = 'laptop'

const GLANCES: Partial<Record<VrmBodyAction | IdleState | typeof AT_LAPTOP, Glance>> = {
  reading: DOWN,
  slump: DOWN,
  sigh: DOWN,
  doze: DOWN,
  [AT_LAPTOP]: { x: 0, y: -0.55 },
  bow: DOWN,
  drowsy: DOWN,
  'check-phone': DOWN,
  'check-nails': { x: -0.3, y: -0.4 },
  focus: { x: 0, y: -0.3 },
  thinking: { x: 0.45, y: 0.4 },
  shy: { x: 0.4, y: -0.4 },
  pout: { x: 0.5, y: -0.05 },
  stretch: { x: 0, y: 0.3 },
  'crystal-ball': { x: 0, y: -0.5 },
  juggle: { x: 0, y: 0.35 },
  balloons: { x: -0.2, y: 0.5 },
  umbrella: { x: 0.35, y: 0.25 },
  sparkler: { x: -0.35, y: 0.1 },
  brigadeiro: DOWN,
  pamonha: { x: 0, y: -0.35 },
  cafezinho: { x: 0, y: -0.4 },
  football: { x: 0, y: -0.2 },
  kite: { x: -0.2, y: 0.55 },
  sweep: DOWN,
  vacuum: DOWN,
  'wash-dishes': DOWN,
  ironing: DOWN,
  'chop-veggies': DOWN,
  knitting: DOWN,
  nap: DOWN,
  study: { x: 0, y: -0.5 },
  'feel-cold': { x: 0.15, y: -0.3 },
  'snow-day': { x: 0.2, y: 0.3 },
  'open-fridge': { x: -0.4, y: 0 },
  'water-glass': { x: 0.1, y: -0.3 },
  'pet-cat': { x: 0, y: -0.45 },
  pancake: { x: -0.1, y: 0.1 },
  painting: { x: -0.45, y: -0.1 },
  'hang-laundry': { x: -0.35, y: 0.15 },
  'tummy-ache': { x: 0, y: -0.25 },
  'hands-behind-back': { x: -0.3, y: 0.15 },
  'humming-sway': { x: 0.25, y: 0.2 },
}

/** Eyes jump, they do not glide. */
const EYE_OMEGA = 26
/** Seconds talking to the face, then off it while the next words are found. */
const LOOK_SEC: readonly [number, number] = [2.2, 5]
const AWAY_SEC: readonly [number, number] = [0.5, 1.1]
const WORD_SEARCH: readonly Glance[] = [
  { x: 0.4, y: 0.25 },
  { x: -0.4, y: 0.2 },
  { x: 0.35, y: -0.3 },
  { x: -0.3, y: -0.35 },
]

export class GlanceDriver {
  private readonly sx: SpringState = { value: 0, velocity: 0 }
  private readonly sy: SpringState = { value: 0, velocity: 0 }
  private goal: Glance = AT_PERSON
  private away = false
  private left = 0

  constructor(private readonly rand: () => number = Math.random) {}

  get x(): number {
    return this.sx.value
  }

  get y(): number {
    return this.sy.value
  }

  /** `subject` is the gesture or idle state on screen. */
  aim(subject: string | null, speaking: boolean, dt: number): void {
    const own = subject ? GLANCES[subject as keyof typeof GLANCES] : undefined
    if (own || !speaking) {
      this.goal = own ?? AT_PERSON
      this.away = false
      this.left = LOOK_SEC[0]
      return
    }
    this.left -= dt
    if (this.left > 0) return
    this.away = !this.away
    const [min, max] = this.away ? AWAY_SEC : LOOK_SEC
    this.left = min + this.rand() * (max - min)
    this.goal = this.away ? (WORD_SEARCH[Math.floor(this.rand() * WORD_SEARCH.length)] ?? AT_PERSON) : AT_PERSON
  }

  advance(dt: number): void {
    springTo(this.sx, this.goal.x, EYE_OMEGA, dt)
    springTo(this.sy, this.goal.y, EYE_OMEGA, dt)
  }
}
