import type { VrmBodyAction } from '@mika/sdk/contracts'

/** The dates Mika dresses up for, by the PC's own calendar. Mirrored in `festiveLook` (`config/schemas/character.rs`). */
export const FESTIVE_DATES = [
  'christmas',
  'new-year',
  'carnival',
  'easter',
  'geek-pride',
  'valentines',
  'festa-junina',
  'halloween',
] as const
export type FestiveDate = (typeof FESTIVE_DATES)[number]

/** Two emotes for each date. */
export const FESTIVE_EMOTES = {
  christmas: ['santa-gift', 'christmas-tree'],
  'new-year': ['fireworks', 'countdown'],
  carnival: ['carnival', 'tambourine'],
  easter: ['easter-egg', 'egg-hunt'],
  'geek-pride': ['d20', 'potion'],
  valentines: ['love-letter', 'chocolate-box'],
  'festa-junina': ['fishing-game', 'bonfire'],
  halloween: ['pumpkin', 'ghost'],
} as const satisfies Record<FestiveDate, readonly VrmBodyAction[]>

/** `auto` follows the calendar; a date's own name keeps her dressed for it all year. */
export const FESTIVE_LOOKS = ['auto', 'off', ...FESTIVE_DATES] as const
export type FestiveLook = (typeof FESTIVE_LOOKS)[number]
export const DEFAULT_FESTIVE_LOOK: FestiveLook = 'auto'

const DAY_MS = 86_400_000
/** Whole days, free of clock changes: only the local date counts. */
const dayNumber = (year: number, month: number, day: number): number => Date.UTC(year, month - 1, day) / DAY_MS

/** Easter Sunday of the Gregorian calendar (Meeus/Jones/Butcher). */
function easterDay(year: number): number {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114
  return dayNumber(year, Math.floor(f / 31), (f % 31) + 1)
}

/** Shrove Tuesday, counted back from Easter Sunday. */
const CARNIVAL_BEFORE_EASTER = 47

/** `[month, first day, last day]`, the narrower dates before the season around them. */
const FIXED: readonly (readonly [FestiveDate, number, number, number])[] = [
  ['new-year', 1, 1, 1],
  ['geek-pride', 5, 25, 25],
  // Brazil's own date; the rest of June is the festa junina.
  ['valentines', 6, 12, 12],
  ['festa-junina', 6, 1, 30],
  ['halloween', 10, 25, 31],
  ['new-year', 12, 31, 31],
  ['christmas', 12, 1, 30],
]

export function festiveDateOn(now: Date): FestiveDate | null {
  const [year, month, day] = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  const toEaster = easterDay(year) - dayNumber(year, month, day)
  if (toEaster >= 0 && toEaster <= 2) return 'easter'
  if (toEaster >= CARNIVAL_BEFORE_EASTER && toEaster <= CARNIVAL_BEFORE_EASTER + 3) return 'carnival'
  return FIXED.find(([, at, from, to]) => at === month && day >= from && day <= to)?.[0] ?? null
}

export const isFestiveLook = (value: unknown): value is FestiveLook =>
  (FESTIVE_LOOKS as readonly unknown[]).includes(value)

export function resolveFestiveLook(look: FestiveLook, now: Date): FestiveDate | null {
  if (look === 'off') return null
  return look === 'auto' ? festiveDateOn(now) : look
}

const EMOTE_DATES = new Map<string, FestiveDate>(
  FESTIVE_DATES.flatMap((date) => FESTIVE_EMOTES[date].map((emote) => [emote, date] as const)),
)

/** She dresses for the date while she plays one of its emotes, whatever the day. */
export const festiveDateOfEmote = (emote: string | undefined): FestiveDate | null =>
  (emote && EMOTE_DATES.get(emote)) || null
