import type { ChatAttachmentPreview } from '@mika/sdk/contracts'
import type { useI18n } from '../hooks/useI18n'
import { stripActionTags } from '../lib/avatar-tags'
import { downloadBlobAs } from '../lib/download-blob'
import type { Message } from './chat-history-components'
import type { ChatToolTrace } from './chat-history-utils'

export const FETCH_TIMEOUT_MS = 5000

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

type StoredMessage = {
  id: string
  role: string
  content: string
  timestamp: number
  attachmentPreviews?: ChatAttachmentPreview[]
  sessionId?: string
  sessionTitle?: string
}
export type StoredChatMessage = StoredMessage

export type CrossSessionSearchRow = {
  id: string
  role: string
  content: string
  timestamp: number
  sessionId: string
  sessionTitle: string
}

function parseToolTrace(id: string, content: string): ChatToolTrace | null {
  try {
    const row = JSON.parse(content) as Partial<ChatToolTrace>
    if (typeof row.name !== 'string' || !row.name) return null
    const durationMs = typeof row.durationMs === 'number' ? row.durationMs : undefined
    return {
      id,
      name: row.name,
      ok: row.ok !== false,
      ...(row.stillRunning === true ? { stillRunning: true } : {}),
      summary: typeof row.summary === 'string' ? row.summary : '',
      durationMs,
      ...(typeof row.photo === 'string' ? { photo: row.photo } : {}),
    }
  } catch {
    return null
  }
}

/** The request of a stopped or failed turn is the user's to read, but the backend never sends it to the model again. */
function withShownRole(message: StoredMessage): StoredMessage {
  return message.role === 'user-unanswered' ? { ...message, role: 'user' } : message
}

/** What she ran for a reply, and the photos that came out of it. */
function traces(tools: ChatToolTrace[]): Pick<Message, 'tools' | 'photos'> {
  const photos = tools.flatMap((tool) => tool.photo ?? [])
  return { ...(tools.length > 0 ? { tools } : {}), ...(photos.length > 0 ? { photos } : {}) }
}

/** Stored rows → bubbles. `tool` rows are not speech: they attach to the reply, or to the notice of a stopped/failed turn, that follows them. */
export function toHistoryMessages(messages: StoredMessage[]): Message[] {
  const result: Message[] = []
  let pendingTools: ChatToolTrace[] = []
  for (const stored of messages) {
    const message = withShownRole(stored)
    if (message.role === 'tool') {
      const trace = parseToolTrace(message.id, message.content)
      if (trace) pendingTools.push(trace)
      continue
    }
    if (message.role !== 'user' && message.role !== 'assistant' && message.role !== 'system') continue
    const bubble = message as Message
    const content = bubble.role === 'assistant' ? stripActionTags(bubble.content) : bubble.content
    result.push({ ...bubble, content, ...(bubble.role === 'user' ? {} : traces(pendingTools)) })
    pendingTools = []
  }
  return result
}

/** Cross-session search rows → bubbles, deduped by message id and carrying their conversation badge. */
export function toCrossSessionMessages(rows: CrossSessionSearchRow[]): Message[] {
  const seen = new Set<string>()
  const unique = rows.filter((row) => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
  return toHistoryMessages(unique)
}

export function downloadBlob(blob: Blob, extension: string) {
  downloadBlobAs(blob, `mika-chat-${Date.now()}.${extension}`)
}

const SPEAKER = {
  user: 'shell.history.roleUser',
  assistant: 'shell.history.roleMika',
  system: 'shell.history.roleSystem',
} as const

/** Notes as a Markdown file. The blank line before `---` matters: glued to the text, it turns the message into a heading. */
export function historyToMarkdown(history: Message[], t: ReturnType<typeof useI18n>['t'], locale: string): string {
  const notes = history.map((m) => {
    const date = new Date(m.timestamp).toLocaleString(locale)
    return `### **${t(SPEAKER[m.role])}** _(${date})_\n\n${m.content}\n`
  })
  return `# ${t('shell.history.title')} - Mika\n\n${notes.join('\n---\n\n')}`
}
