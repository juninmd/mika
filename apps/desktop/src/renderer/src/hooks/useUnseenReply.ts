import { useEffect, useState } from 'react'
import { useChatStore } from '../store/useChatStore'

/**
 * A reply of hers arrived while nothing on screen showed text (`visible`: bubbles or history).
 * Compares times, not ids: the stored conversation loads after mount and is not news.
 */
export function useUnseenReply(visible: boolean): boolean {
  const lastReplyAt = useChatStore((s) => s.messages.findLast((m) => m.role === 'assistant')?.timestamp ?? 0)
  const [seenAt, setSeenAt] = useState(() => Date.now())
  // biome-ignore lint/correctness/useExhaustiveDependencies: `lastReplyAt` is trigger-only — a reply that lands on screen is seen.
  useEffect(() => {
    if (visible) setSeenAt(Date.now())
  }, [visible, lastReplyAt])
  return !visible && lastReplyAt > seenAt
}
