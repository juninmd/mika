import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Translate } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import { useVisionMonitorStore } from './vision-monitor-store'

const ACTIVE_MS = 3000
const FRESH_MINUTE_S = 60

/** Feeds the store while the monitor is on screen; `active` pulses for a moment after each event. */
export function useObservationFeed(): boolean {
  const { record, restore } = useVisionMonitorStore.getState()
  const [active, setActive] = useState(false)
  const fadeRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const unsubscribe = getElectronApi()?.runtime?.onScreenObservation?.((payload) => {
      if (fadeRef.current) clearTimeout(fadeRef.current)
      record(payload)
      setActive(true)
      fadeRef.current = setTimeout(() => setActive(false), ACTIVE_MS)
    })
    void restore()
    return () => {
      unsubscribe?.()
      if (fadeRef.current) clearTimeout(fadeRef.current)
    }
  }, [record, restore])

  return active
}

/** Re-renders the caller when "há 5s" would read differently, and not at all while hidden. */
export function useRelativeTimeTick(lastAt: number): void {
  const [, setBucket] = useState(0)
  useEffect(() => {
    if (!lastAt) return
    const tick = () => {
      if (document.hidden) return
      const seconds = Math.floor((Date.now() - lastAt) / 1000)
      const bucket = seconds < FRESH_MINUTE_S ? Math.floor(seconds / 5) : Math.floor(seconds / 60) + FRESH_MINUTE_S / 5
      setBucket(bucket)
    }
    const interval = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [lastAt])
}

type CaptureResult = { success?: boolean; error?: string; errorCode?: string }

/**
 * Looks at the screen now through the SAME `vision_capture` tool the model calls. The analysis comes
 * back as a regular screen observation, so the feed above draws it; only a failure needs a message.
 */
export function useVisionRefresh(t: Translate) {
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setRefreshing(true)
    setError(null)
    try {
      const args = { action: 'screenshot', prompt: t('settings.vision.monitor.refreshPrompt') }
      const result = (await getElectronApi().runtime.executeTool('vision_capture', args, 'background')) as CaptureResult
      if (result.errorCode === 'unavailable') setError(t('settings.vision.monitor.refreshUnavailable'))
      else if (result.success === false) setError(result.error ?? t('settings.vision.monitor.refreshError'))
    } catch (err) {
      setError(toDisplayError(err, t('settings.vision.monitor.refreshError')))
    } finally {
      setRefreshing(false)
    }
  }, [t])

  return { refreshing, error, refresh }
}
