import type { AcpPromptImage } from '@mika/sdk/contracts'
import { create } from 'zustand'

export type AcpAttachedFile = { path: string; name: string }
/** `path` is missing in a pasted image. */
export type AcpAttachedImage = AcpPromptImage & { path?: string }
export type AcpRequest = { text: string; images: AcpAttachedImage[]; files: AcpAttachedFile[] }

type AcpQueueState = {
  /** Requests written while each session's agent was busy, oldest first. */
  queues: Record<string, AcpRequest[]>
  enqueue: (sessionId: string, request: AcpRequest) => void
  /** Takes one request out of the queue and returns it. */
  take: (sessionId: string, index: number) => AcpRequest | undefined
}

export const useAcpQueueStore = create<AcpQueueState>((set, get) => ({
  queues: {},
  enqueue: (sessionId, request) =>
    set(({ queues }) => ({ queues: { ...queues, [sessionId]: [...(queues[sessionId] ?? []), request] } })),
  take: (sessionId, index) => {
    const queue = get().queues[sessionId] ?? []
    set(({ queues }) => ({ queues: { ...queues, [sessionId]: queue.filter((_, position) => position !== index) } }))
    return queue[index]
  },
}))
