import { getLocale } from '@mika/sdk/i18n'
import type { Translate } from '../../src/hooks/useI18n'

export type Observation = {
  id: string
  analysis: string
  foregroundApp?: { title?: string | null; processName?: string | null }
  isLikelyGame?: boolean
  isFunny?: boolean
  memeContext?: string
  at: number
  people?: Array<{ name: string; type?: string | null; confidence?: string | null }>
  /** The model that read the screen; absent only on observations no model produced. */
  reading?: { provider: string; model: string; durationMs: number }
}

export type ObservationPayload = Omit<Observation, 'at' | 'id'> & { at?: number }

export const MAX_HISTORY = 20

export function relativeTime(ms: number, t: Translate): string {
  const diff = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (diff < 5) return t('settings.vision.monitor.time.now')
  if (diff < 60) return t('settings.vision.monitor.time.secondsAgo').replace('{{count}}', String(diff))
  return t('settings.vision.monitor.time.minutesAgo').replace('{{count}}', String(Math.round(diff / 60)))
}

export function readingLabel({ model, durationMs }: { model: string; durationMs: number }, t: Translate): string {
  const seconds = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(durationMs / 1000)
  return t('settings.vision.monitor.readBy').replace('{{model}}', model).replace('{{seconds}}', seconds)
}

export function observationFromPayload(payload: ObservationPayload): Observation {
  return {
    analysis: payload.analysis,
    foregroundApp: payload.foregroundApp,
    isLikelyGame: payload.isLikelyGame,
    isFunny: payload.isFunny,
    memeContext: payload.memeContext,
    at: payload.at ?? Date.now(),
    people: payload.people,
    reading: payload.reading,
    id: crypto.randomUUID(),
  }
}

/** Two readings of the same window within this span are one observation being refined, not two. */
const SAME_WINDOW_MS = 6000

export function mergeObservation(history: Observation[], next: Observation): Observation[] {
  const [latest, ...older] = history
  const sameWindow =
    latest &&
    latest.foregroundApp?.title === next.foregroundApp?.title &&
    latest.foregroundApp?.processName === next.foregroundApp?.processName &&
    next.at - latest.at < SAME_WINDOW_MS
  return sameWindow ? [{ ...latest, ...next, at: latest.at }, ...older] : [next, ...history].slice(0, MAX_HISTORY)
}
