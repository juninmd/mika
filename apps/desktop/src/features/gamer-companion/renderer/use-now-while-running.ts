import { useEffect, useState } from 'react'

const TICK_MS = 1_000

/** Current time, refreshed every second only while `running`; the interval is cleared when it stops. */
export function useNowWhileRunning(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [running])

  return now
}
