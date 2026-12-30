import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import type { Message } from './chat-history-components'
import { FETCH_TIMEOUT_MS, toCrossSessionMessages, withTimeout } from './chat-history-panel-utils'

export type HistorySearchScope = 'this' | 'all'

/** Bounded backend search over the recent conversations, only while the "all" scope has a query. */
export function useCrossSessionSearch(scope: HistorySearchScope, query: string) {
  const { t } = useI18n()
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const active = scope === 'all' && query.trim().length > 0

  useEffect(() => {
    if (!active) return
    let cancelled = false
    setLoading(true)
    setError(null)
    const run = async () => {
      try {
        const result = await withTimeout(getElectronApi().runtime.searchChatSessions(), FETCH_TIMEOUT_MS)
        if (cancelled) return
        setMessages(toCrossSessionMessages(result.messages ?? []))
      } catch (err) {
        if (cancelled) return
        rendererLog.error('[ChatHistory] cross-session search failed', { error: err, query, attempt })
        setMessages([])
        setError(t('shell.history.searchAllFailed'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [active, query, attempt, t])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  return { active, messages, loading, error, retry }
}
