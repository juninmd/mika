import { create } from 'zustand'

type AcpQueueState = {
  /** Requests written while each session's agent was busy, oldest first. */
  queues: Record<string, string[]>
  enqueue: (sessionId: string, text: string) => void
  /** Takes one request out of the queue and returns it. */
  take: (sessionId: string, index: number) => string | undefined
}

export const useAcpQueueStore = create<AcpQueueState>((set, get) => ({
  queues: {},
  enqueue: (sessionId, text) =>
    set(({ queues }) => ({ queues: { ...queues, [sessionId]: [...(queues[sessionId] ?? []), text] } })),
  take: (sessionId, index) => {
    const queue = get().queues[sessionId] ?? []
    set(({ queues }) => ({ queues: { ...queues, [sessionId]: queue.filter((_, position) => position !== index) } }))
    return queue[index]
  },
}))
