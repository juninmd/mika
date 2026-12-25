import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { useEffect } from 'react'
import { canPrompt } from '../../src/lib/acp-session-helpers'
import { useAcpQueueStore } from '../../src/store/useAcpQueueStore'

const EMPTY: string[] = []

/** Sends each session's next queued request as soon as its agent is free, whichever session is open. */
export function useAcpQueue(
  sessions: AcpSessionMetadata[],
  activeSessionId: string | undefined,
  send: (sessionId: string, text: string) => Promise<void>,
) {
  const { queues, enqueue, take } = useAcpQueueStore()

  useEffect(() => {
    for (const session of sessions) {
      if (!queues[session.id]?.length || !canPrompt(session.status)) continue
      const text = take(session.id, 0)
      if (text) void send(session.id, text)
    }
  }, [sessions, queues, take, send])

  return {
    queued: (activeSessionId && queues[activeSessionId]) || EMPTY,
    enqueue,
    takeQueued: (index: number) => (activeSessionId ? take(activeSessionId, index) : undefined),
  }
}
