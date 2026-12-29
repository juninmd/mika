import type { ChatHistoryMessage } from './chat-history-utils'

/** Vertical rhythm between bubbles: tighter for one speaker continuing, generous across turns. */
export function historyRowSpacing(previous: ChatHistoryMessage | undefined, message: ChatHistoryMessage): string {
  if (!previous) return ''
  return previous.role === message.role ? 'pt-2' : 'pt-4'
}
