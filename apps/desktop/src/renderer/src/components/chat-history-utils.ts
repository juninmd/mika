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
}

export type ChatHistoryMessage = {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  /** Falada ou digitada. Ausente em mensagens gravadas antes desta coluna existir. */
  source?: 'voice' | 'text'
  /** Tools run for this reply (assistant only); absent when she answered without any. */
  tools?: ChatToolTrace[]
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

  const added = sessionMessages.filter((live) => {
    if (known.has(live.id)) return false
    const rows = unpaired.get(sameText(live)) ?? []
    const pair = rows.findIndex((stored) => stored.timestamp >= live.timestamp - STORED_BEFORE_LIVE_MS)
    if (pair === -1) return true
    rows.splice(pair, 1)
    return false
  })
  if (added.length === 0) return remoteMessages
  return [...remoteMessages, ...added].sort((left, right) => left.timestamp - right.timestamp)
}
