export interface RecheckTimer {
  /** Schedules `onFire` after the interval; a no-op while a recheck is already pending. */
  arm(): void
  disarm(): void
}

/** One-shot timer that re-arms only when the callback asks for it, so a paused loop keeps polling. */
export function createRecheckTimer(onFire: () => void, intervalMs: number): RecheckTimer {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    arm() {
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        onFire()
      }, intervalMs)
    },
    disarm() {
      if (!timer) return
      clearTimeout(timer)
      timer = null
    },
  }
}
