import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { create } from 'zustand'
import { type AgentRuns, dropExpiredRuns, trackRuns } from '../lib/agent-tasks'

type AgentTasksState = {
  runs: AgentRuns
  open: boolean
  selectedId: string | null
  /** What the owner is writing to each agent; closing the panel does not lose it. */
  drafts: Record<string, string>
  errors: Record<string, string>
  track: (sessions: readonly AcpSessionMetadata[]) => void
  expire: () => void
  dismiss: (id: string) => void
  setOpen: (open: boolean) => void
  select: (id: string) => void
  setDraft: (id: string, text: string) => void
  /** Gives a request that was not sent back to the field, before what is already there. */
  restoreDraft: (id: string, text: string) => void
  setError: (id: string, message: string) => void
}

export const useAgentTasksStore = create<AgentTasksState>((set) => ({
  runs: {},
  open: false,
  selectedId: null,
  drafts: {},
  errors: {},
  track: (sessions) => set(({ runs }) => ({ runs: trackRuns(runs, sessions, Date.now()) })),
  // Nothing leaves the list while the owner is looking at it.
  expire: () => set(({ runs, open }) => ({ runs: open ? runs : dropExpiredRuns(runs, Date.now()) })),
  dismiss: (id) =>
    set(({ runs: { [id]: _gone, ...runs }, open }) => ({ runs, open: open && Object.keys(runs).length > 0 })),
  setOpen: (open) => set({ open }),
  select: (selectedId) => set({ selectedId }),
  setDraft: (id, text) =>
    set(({ drafts, errors }) => ({ drafts: { ...drafts, [id]: text }, errors: { ...errors, [id]: '' } })),
  restoreDraft: (id, text) =>
    set(({ drafts }) => ({ drafts: { ...drafts, [id]: [text, drafts[id]].filter(Boolean).join('\n') } })),
  setError: (id, message) => set(({ errors }) => ({ errors: { ...errors, [id]: message } })),
}))
