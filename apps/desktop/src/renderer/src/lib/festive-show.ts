import type { VrmBodyAction } from '@mika/sdk/contracts'
import { FESTIVE_BURSTS } from './festive-ambience'
import { FESTIVE_EMOTES, type FestiveDate } from './festive-calendar'
import type { ScreenBurstId } from './screen-burst'

/** Seconds around midnight: she is ready a minute early and the party winds down before the next one. */
export const SHOW_STARTS = -60
export const SHOW_ENDS = 45
export const FINAL_COUNT = 10

type Act =
  | { emote: VrmBodyAction }
  /** `behind`: painted behind her instead of over the window. */
  | { burst: ScreenBurstId; text?: string; behind?: boolean }
  /** The greeting of the date, in the language of the app. */
  | { headline: true }
  /** A line of her own, written by the LLM. */
  | { say: 'minute' | 'midnight' }
/** `at`: seconds from midnight. `until`: still worth playing that late, for who opens the app halfway. */
export type ShowCue = Act & { at: number; until?: number }

const COUNT: readonly ShowCue[] = [
  { at: SHOW_STARTS, until: -FINAL_COUNT - 2, emote: 'midnight' },
  { at: SHOW_STARTS + 1, until: -35, say: 'minute' },
  { at: -45, burst: 'sparkle', behind: true },
  { at: -30, burst: 'sparkle', behind: true },
  { at: -20, burst: 'sparkle', behind: true },
  // Back in step with the clock, or picked up again if she was asked for something else meanwhile.
  { at: -FINAL_COUNT, until: -2, emote: 'midnight' },
  ...Array.from({ length: FINAL_COUNT }, (_, i): ShowCue => {
    const left = FINAL_COUNT - i
    return { at: -left, burst: 'count', text: String(left), behind: true }
  }),
  { at: 0, until: 5, headline: true },
  { at: 0, burst: 'confetti' },
  { at: 0.4, until: 15, say: 'midnight' },
]

/** The sky never goes dark: two finales, with every party trick she knows in between. */
const newYearParty = (year: number): readonly ShowCue[] => [
  { at: 0, burst: 'year', text: String(year), behind: true },
  { at: 0.2, burst: 'finale', behind: true },
  { at: 2.6, burst: 'streamers' },
  { at: 5, emote: 'toast' },
  { at: 10.2, emote: 'fireworks' },
  { at: 17.2, emote: 'confetti-cannon' },
  { at: 21.6, emote: 'sparkler' },
  { at: 24, burst: 'finale', behind: true },
  { at: 27.6, emote: 'disco' },
  { at: 33, emote: 'pom-poms' },
  { at: 36, burst: 'confetti' },
  { at: 39, emote: 'heart' },
]

const partyOf = (date: FestiveDate): readonly ShowCue[] => {
  const bursts = FESTIVE_BURSTS[date]
  return [
    { at: 0.6, burst: 'fireworks', behind: true },
    { at: 2.6, burst: bursts[0] },
    { at: 5, emote: FESTIVE_EMOTES[date][0] },
    { at: 12.4, emote: FESTIVE_EMOTES[date][1] },
    { at: 20, burst: bursts[bursts.length - 1] },
  ]
}

/** Everything that happens around the midnight of a date. */
export const showCues = (date: FestiveDate, year: number): readonly ShowCue[] => [
  ...COUNT,
  ...(date === 'new-year' ? newYearParty(year) : partyOf(date)),
]

/** A second for her to lift the clock before the first number. */
export const REHEARSAL_STARTS = -FINAL_COUNT - 1
/** Picked on the wheel, any day: the last seconds of the year and the whole party, without spending a line of hers. */
export const rehearsalCues = (year: number): readonly ShowCue[] => [
  { at: REHEARSAL_STARTS, emote: 'midnight' },
  ...showCues('new-year', year).filter((cue) => cue.at >= -FINAL_COUNT && !('say' in cue)),
]

/** A cue this late (s) has lost its moment. */
const GRACE = 1.5

/** Plays each cue at its second around `zero` (epoch ms), by the wall clock. Returns the way to stop. */
export function runShow(cues: readonly ShowCue[], zero: number, play: (cue: ShowCue) => void): () => void {
  const isLate = (cue: ShowCue) => Date.now() > zero + (cue.until ?? cue.at + GRACE) * 1000
  const timers = cues
    .filter((cue) => !isLate(cue))
    .map((cue) =>
      setTimeout(
        () => {
          if (!isLate(cue)) play(cue)
        },
        Math.max(0, zero + cue.at * 1000 - Date.now()),
      ),
    )
  return () => timers.forEach(clearTimeout)
}
