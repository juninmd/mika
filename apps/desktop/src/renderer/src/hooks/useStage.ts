import { useEffect, useSyncExternalStore } from 'react'
import { followStageMargin, isStageFree } from '../lib/stage'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

export function useStageFree(): boolean {
  return useSyncExternalStore(subscribe, isStageFree)
}

/** Keeps the stage in step with the real window; once per avatar window. */
export function useStageMargin(): void {
  useEffect(() => followStageMargin(), [])
}
