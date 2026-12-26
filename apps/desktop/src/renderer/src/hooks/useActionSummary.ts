import { useEffect } from 'react'
import { create } from 'zustand'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** Enough for every request that can be waiting at once; older ones were already answered. */
const KEPT = 20

type SummaryState = { summaries: Record<string, string | null> }

const useSummaryStore = create<SummaryState>(() => ({ summaries: {} }))

function keep(requestId: string, summary: string | null): void {
  useSummaryStore.setState(({ summaries }) => ({
    summaries: Object.fromEntries([...Object.entries(summaries), [requestId, summary] as const].slice(-KEPT)),
  }))
}

/** Once per window: a summary can arrive while its request still waits behind another dialog. */
export function useActionSummaryBridge(): void {
  useEffect(() => {
    try {
      return getElectronApi().runtime.onActionSummary(({ requestId, summary }) => keep(requestId, summary))
    } catch (error) {
      rendererLog.warn('[ActionSummary] event bridge unavailable', error)
    }
  }, [])
}

/** `undefined` while it is being written, `null` when the model could not write one. */
export const useActionSummary = (requestId: string): string | null | undefined =>
  useSummaryStore((state) => state.summaries[requestId])
