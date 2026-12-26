import { useEffect, useMemo, useState } from 'react'
import { isWorkingStatus } from '../../settings/acp/acp-view'
import { type AgentTask, agentTasks } from '../lib/agent-tasks'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useAcpStore } from '../store/useAcpStore'
import { useAgentTasksStore } from '../store/useAgentTasksStore'

/** Events carry neither the folder nor whether the agent can pick a conversation up; the backend's list does. */
async function loadDetails(): Promise<void> {
  const { sessions } = await getElectronApi().runtime.listAcpSessions()
  for (const listed of sessions) {
    const known = useAcpStore.getState().sessions.find(({ id }) => id === listed.id)
    if (!known && !isWorkingStatus(listed.status)) continue
    // The list may be older than the events that arrived while it was on its way.
    const live = known && { status: known.status, background: known.background, updatedAt: known.updatedAt }
    useAcpStore.getState().upsertSession({ ...listed, ...live })
  }
}

/** Seconds on the clock, only while something is on screen. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => {
      useAgentTasksStore.getState().expire()
      setNow(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

/** The coding agents at work, followed from the ACP events of this window. */
export function useAgentTasks(): { tasks: AgentTask[]; now: number } {
  const sessions = useAcpStore((state) => state.sessions)
  const timelines = useAcpStore((state) => state.timelines)
  const runs = useAgentTasksStore((state) => state.runs)

  useEffect(() => useAgentTasksStore.getState().track(sessions), [sessions])

  const working = sessions
    .filter(({ status }) => isWorkingStatus(status))
    .map(({ id, status }) => `${id}:${status}`)
    .join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `working` is the trigger; what it says is read from the store.
  useEffect(() => {
    loadDetails().catch((reason) => rendererLog.warn('[AgentTasks] session list unavailable', reason))
  }, [working])

  const tasks = useMemo(() => agentTasks(sessions, timelines, runs), [sessions, timelines, runs])
  return { tasks, now: useNow(tasks.length > 0) }
}
