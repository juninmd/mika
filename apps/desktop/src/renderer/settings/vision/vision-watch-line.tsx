import type { VisionWatchStatus } from '@mika/sdk/contracts'
import { useEffect, useState } from 'react'
import type { Translate } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import { relativeTime } from './vision-monitor-model'

const POLL_MS = 3000
const NEEDS_ATTENTION: readonly VisionWatchStatus['outcome'][] = [
  'providerBlocked',
  'captureRefused',
  'analysisFailed',
  'noWindowProbe',
]

/** Says why the last periodic look did not bring anything new, so an idle monitor does not look broken. */
export function VisionWatchLine({ t }: { t: Translate }) {
  const status = useWatchStatus()
  if (!status) return null
  const tone = NEEDS_ATTENTION.includes(status.outcome) ? 'text-warn' : 'text-text-subtle'
  return (
    <p className={`text-caption leading-snug ${tone}`}>
      {t(`settings.vision.monitor.watch.${status.outcome}`)}{' '}
      <span className="whitespace-nowrap tabular-nums">({relativeTime(status.at, t)})</span>
    </p>
  )
}

function useWatchStatus(): VisionWatchStatus | null {
  const [status, setStatus] = useState<VisionWatchStatus | null>(null)
  useEffect(() => {
    let alive = true
    const read = () => {
      if (document.hidden) return
      getElectronApi()
        .runtime.getVisionWatchStatus()
        // Always a new object, so the "12s atrás" moves on even when the outcome is the same.
        .then((next) => alive && setStatus(next))
        // An unreadable status must not leave the previous one posing as current.
        .catch(() => alive && setStatus(null))
    }
    read()
    const interval = setInterval(read, POLL_MS)
    return () => {
      alive = false
      clearInterval(interval)
    }
  }, [])
  return status
}
