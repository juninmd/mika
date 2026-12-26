import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useEffect } from 'react'
import { requestRoute } from '../lib/agent-tasks'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useAcpQueueStore } from '../store/useAcpQueueStore'
import { useAcpStore } from '../store/useAcpStore'
import { useAgentTasksStore } from '../store/useAgentTasksStore'

const runtime = () => getElectronApi().runtime
const nextInLine = (id: string) => useAcpQueueStore.getState().take(id, 0)

/** A request refused before any event leaves the optimistic status behind. */
async function reloadStatus(id: string): Promise<void> {
  const { sessions } = await runtime().listAcpSessions()
  const listed = sessions.find((session) => session.id === id)
  if (listed) useAcpStore.getState().upsertSession(listed)
}

function giveBack(id: string, text: string, reason: string): void {
  useAgentTasksStore.getState().restoreDraft(id, text)
  useAgentTasksStore.getState().setError(id, reason)
}

async function deliver(session: AcpSessionMetadata, text: string): Promise<void> {
  const { id } = session
  const direct = requestRoute(session) === 'prompt'
  // Before the backend confirms, so the next queued request does not follow this one straight away.
  useAcpStore.getState().markRunning(id)
  try {
    if (direct) await runtime().promptAcpSession({ sessionId: id, text })
    else await runtime().continueAcpTask(id, text)
  } catch (reason) {
    rendererLog.warn('[AgentTasks] request refused', reason)
    // An agent stopped by the owner may also end in an error; that is no news to them.
    if (!useAgentTasksStore.getState().runs[id]?.stopping) giveBack(id, text, toErrorMessage(reason))
    await reloadStatus(id).catch((error) => rendererLog.warn('[AgentTasks] session reload failed', error))
  }
}

/** Sends now, or as soon as the agent is free. */
export function sendToAgent(session: AcpSessionMetadata, text: string): void {
  useAgentTasksStore.getState().setDraft(session.id, '')
  useAcpQueueStore.getState().enqueue(session.id, { text, images: [], files: [] })
}

async function cancel(id: string): Promise<void> {
  try {
    await runtime().cancelAcpSession(id)
    useAcpStore.getState().dropSessionPermissions(id)
  } catch (reason) {
    useAgentTasksStore.getState().setError(id, toErrorMessage(reason))
  }
}

/** Stops the agent for good: what was waiting in line goes back to the field instead of starting it again. */
export async function stopAgent(id: string): Promise<void> {
  const waiting: string[] = []
  for (let request = nextInLine(id); request; request = nextInLine(id)) waiting.push(request.text)
  if (waiting.length > 0) useAgentTasksStore.getState().restoreDraft(id, waiting.join('\n'))
  await cancel(id)
}

/** Interrupts the current turn; the first request in line follows it. */
export const interruptAgent = cancel

/** Hands each agent its next request once it is free. Mounted once, in the main window. */
export function useAgentTaskRequests(noAgentLeft: string): void {
  const sessions = useAcpStore((state) => state.sessions)
  const queues = useAcpQueueStore((state) => state.queues)

  useEffect(() => {
    for (const session of sessions) {
      const route = requestRoute(session)
      if (!queues[session.id]?.length || route === 'wait') continue
      const request = nextInLine(session.id)
      if (!request) continue
      if (route === 'none') giveBack(session.id, request.text, noAgentLeft)
      else void deliver(session, request.text)
    }
  }, [sessions, queues, noAgentLeft])
}
