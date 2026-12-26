import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { prefersReducedMotion } from '../lib/effect-quality'
import { startFestiveAmbience } from '../lib/festive-ambience'
import {
  DEFAULT_FESTIVE_LOOK,
  type FestiveDate,
  type FestiveLook,
  isFestiveLook,
  resolveFestiveLook,
} from '../lib/festive-calendar'
import { currentCelebration, subscribeCelebration } from '../lib/festive-stage'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useConfigFlag } from './useConfigFlag'

/** Midnight comes with the window open, and so does a PC waking up days later. */
const RECHECK_MS = 60_000

export function useFestiveLook(): FestiveLook | null {
  // Nothing is worn until the config answers: a hat the person switched off must not flash on screen.
  const [look, setLook] = useState<FestiveLook | null>(null)
  useEffect(() => {
    let eAPI: ReturnType<typeof getElectronApi>
    try {
      eAPI = getElectronApi()
    } catch {
      return
    }
    let alive = true
    const read = (value: unknown) => (isFestiveLook(value) ? value : DEFAULT_FESTIVE_LOOK)
    eAPI.runtime
      .getSettingsConfig()
      .then(({ config }) => {
        const character = config.character as Record<string, unknown> | undefined
        // A change that beat this read is newer than it.
        if (alive) setLook((current) => current ?? read(character?.festiveLook))
      })
      .catch((error: unknown) => rendererLog.debug('[useFestive] config indisponível, sem data temática', { error }))
    const unsubscribe = eAPI.runtime.onConfigChanged((change) => {
      if (change.path === 'character.festiveLook') setLook(read(change.value))
    })
    return () => {
      alive = false
      unsubscribe?.()
    }
  }, [])
  return look
}

/** The date Mika is dressed for now: the one being celebrated, or `character.festiveLook` over the PC's calendar. */
export function useFestiveDate(): FestiveDate | null {
  const look = useFestiveLook()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), RECHECK_MS)
    return () => clearInterval(timer)
  }, [])
  const celebration = useSyncExternalStore(subscribeCelebration, currentCelebration)
  const today = useMemo(() => (look ? resolveFestiveLook(look, now) : null), [look, now])
  return celebration?.date ?? today
}

const useFestiveEffects = (): boolean => useConfigFlag('character.festiveEffects', true) && !prefersReducedMotion()

/** Snow, fireworks or bats now and then over the main window, whatever avatar is on stage. */
export function useFestiveAmbience(onStage: boolean): void {
  const date = useFestiveDate()
  const effects = useFestiveEffects()
  useEffect(() => {
    if (date && effects && onStage) return startFestiveAmbience(date)
  }, [date, effects, onStage])
}

interface FestiveAvatar {
  setFestive: (date: FestiveDate | null, playful?: boolean) => void
}

/** Dresses the avatar on stage; `playful`, she also plays with that date's objects by herself. */
export function useAvatarFestive(
  avatar: { readonly current: FestiveAvatar | null },
  loading: boolean,
  wholeBody: boolean,
): void {
  const date = useFestiveDate()
  const playful = useFestiveEffects() && wholeBody
  useEffect(() => {
    if (!loading) avatar.current?.setFestive(date, playful)
  }, [avatar, date, playful, loading])
}
