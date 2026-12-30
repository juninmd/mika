import type { AppAttachmentPreview } from './app/app-shell.types'

/** One tool Mika ran to produce a reply, as the backend stored it (short, redacted summary). */
export type ChatToolTrace = {
  /** Id of the stored tool row. */
  id: string
  name: string
  ok: boolean
  /** Stopping the turn did not interrupt it, so its real outcome is unknown. */
  stillRunning?: boolean
  summary: string
  durationMs?: number
  /** Address of the photo this tool sent (`selfie`). */
  photo?: string
}

export type ChatHistoryMessage = {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  /** Falada ou digitada. Ausente em mensagens gravadas antes desta coluna existir. */
  source?: 'voice' | 'text'
  /** Images and PDFs sent with this message; stored rows carry the image thumbnails. */
  attachmentPreviews?: AppAttachmentPreview[]
  /** Addresses of the photos she sent with this reply. */
  photos?: string[]
  /** Tools run for this reply (assistant only); absent when she answered without any. */
  tools?: ChatToolTrace[]
  /** Conversation that owns the row when it came from cross-session search. */
  sessionId?: string
  sessionTitle?: string
}

/** The backend stores a turn when it ends, so a stored row is never older than its live bubble; this covers clock rounding. */
const STORED_BEFORE_LIVE_MS = 5_000

const sameText = (message: ChatHistoryMessage) => `${message.role}:${message.content}`

/**
 * Stored rows plus the live bubbles they do not hold yet. A live bubble and its stored row have
 * different ids, so they are paired by text — one row per bubble, and never an older row: saying
 * "ok" again is a new message, not the "ok" from yesterday.
 */
export function mergeHistoryMessages(
  remoteMessages: ChatHistoryMessage[],
  sessionMessages: ChatHistoryMessage[],
): ChatHistoryMessage[] {
  const known = new Set(remoteMessages.map((message) => message.id))
  const sessionIds = new Set(sessionMessages.map((message) => message.id))
  const unpaired = new Map<string, ChatHistoryMessage[]>()
  for (const stored of remoteMessages) {
    if (!sessionIds.has(stored.id)) unpaired.set(sameText(stored), [...(unpaired.get(sameText(stored)) ?? []), stored])
  }

  const withAttachments = new Map<string, ChatHistoryMessage>()
  const added = sessionMessages.filter((live) => {
    if (known.has(live.id)) return false
    const rows = unpaired.get(sameText(live)) ?? []
    const pair = rows.findIndex((stored) => stored.timestamp >= live.timestamp - STORED_BEFORE_LIVE_MS)
    if (pair === -1) return true
    const stored = rows[pair]
    // Stored previews win; the live bubble is only a fallback for legacy rows without them.
    if (stored && !stored.attachmentPreviews?.length && live.attachmentPreviews?.length)
      withAttachments.set(stored.id, { ...stored, attachmentPreviews: live.attachmentPreviews })
    rows.splice(pair, 1)
    return false
  })
  if (added.length === 0 && withAttachments.size === 0) return remoteMessages
  const stored =
    withAttachments.size > 0
      ? remoteMessages.map((message) => withAttachments.get(message.id) ?? message)
      : remoteMessages
  if (added.length === 0) return stored
  return [...stored, ...added].sort((left, right) => left.timestamp - right.timestamp)
}
