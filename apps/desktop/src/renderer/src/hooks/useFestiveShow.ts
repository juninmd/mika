import { t } from '@mika/sdk/i18n'
import { useCallback, useEffect, useRef } from 'react'
import type { AvatarActionRequest } from '../components/avatar/avatar-canvas.types'
import { type Celebration, celebrationAround } from '../lib/festive-calendar'
import { FESTIVE_GREETINGS } from '../lib/festive-labels'
import {
  REHEARSAL_STARTS,
  rehearsalCues,
  runShow,
  SHOW_ENDS,
  SHOW_STARTS,
  type ShowCue,
  showCues,
} from '../lib/festive-show'
import { currentCelebration, setCelebration } from '../lib/festive-stage'
import { rendererLog } from '../lib/renderer-logger'
import { publishScreenBurst } from '../lib/screen-burst'
import { getElectronApi } from '../lib/shell-api'
import { useConfigFlag } from './useConfigFlag'
import { useFestiveLook } from './useFestive'

type Perform = (request: AvatarActionRequest) => void

const MINUTE_MS = 60_000
/** Just past the turn of the minute, so the clock already shows it. */
const PAST_MINUTE_MS = 20

function speak({ date }: Celebration, moment: 'minute' | 'midnight'): void {
  getElectronApi()
    ?.runtime.festiveSpeak({ date, moment })
    .catch((error: unknown) => rendererLog.warn('[useFestiveShow] she could not speak', { moment, error }))
}

function playCue(cue: ShowCue, celebration: Celebration, perform: Perform): void {
  if ('emote' in cue) {
    const from = (Date.now() - celebration.zero) / 1000 - SHOW_STARTS
    perform(cue.emote === 'midnight' ? { name: cue.emote, from } : { name: cue.emote })
  } else if ('burst' in cue) {
    publishScreenBurst({ id: cue.burst, x: 0.5, y: 0.4, text: cue.text, behind: cue.behind })
  } else if ('headline' in cue) {
    publishScreenBurst({ id: 'headline', x: 0.5, y: 0.8, text: t(FESTIVE_GREETINGS[celebration.date]) })
  } else {
    speak(celebration, cue.say)
  }
}

/** Puts a celebration on stage until its last second. Returns the way to call it off. */
function stage(celebration: Celebration, cues: readonly ShowCue[], perform: Perform): () => void {
  setCelebration(celebration)
  const stopCues = runShow(cues, celebration.zero, (cue) => playCue(cue, celebration, perform))
  const curtain = setTimeout(() => setCelebration(null), celebration.zero + SHOW_ENDS * 1000 - Date.now())
  return () => {
    stopCues()
    clearTimeout(curtain)
    setCelebration(null)
  }
}

const yearOf = (zero: number): number => new Date(zero).getFullYear()

/** The year a rehearsal welcomes: the next one, except in the first half of the year, still fresh. */
const rehearsedYear = (now: Date): number => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0)

/**
 * Watches the PC's clock and, a minute before each festive date, hands her the countdown and then the party.
 * Returns the rehearsal: the end of the year, now. `false` when a celebration is already on stage.
 */
export function useFestiveShow(perform: Perform): () => boolean {
  const look = useFestiveLook()
  const effects = useConfigFlag('character.festiveEffects', true)
  const enabled = look !== null && look !== 'off' && effects
  const stop = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout>
    let shown = 0
    const watch = () => {
      const next = celebrationAround(new Date(), -SHOW_STARTS, SHOW_ENDS)
      if (next && next.zero !== shown) {
        shown = next.zero
        stop.current?.()
        stop.current = stage(next, showCues(next.date, yearOf(next.zero)), perform)
      }
      timer = setTimeout(watch, MINUTE_MS - (Date.now() % MINUTE_MS) + PAST_MINUTE_MS)
    }
    watch()
    return () => {
      clearTimeout(timer)
      stop.current?.()
      stop.current = null
    }
  }, [enabled, perform])

  return useCallback(() => {
    if (currentCelebration()) return false
    const zero = Date.now() - REHEARSAL_STARTS * 1000
    stop.current = stage({ date: 'new-year', zero }, rehearsalCues(rehearsedYear(new Date())), perform)
    return true
  }, [perform])
}
