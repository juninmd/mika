import { stripActionTags } from '../hooks/mika-events-helpers'
import type { useI18n } from '../hooks/useI18n'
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

type StoredMessage = { id: string; role: string; content: string; timestamp: number }

function parseToolTrace(id: string, content: string): ChatToolTrace | null {
  try {
    const row = JSON.parse(content) as Partial<ChatToolTrace>
    if (typeof row.name !== 'string' || !row.name) return null
    const durationMs = typeof row.durationMs === 'number' ? row.durationMs : undefined
    return {
      id,
      name: row.name,
      ok: row.ok !== false,
      summary: typeof row.summary === 'string' ? row.summary : '',
      durationMs,
    }
  } catch {
    return null
  }
}

/** Stored rows → bubbles. `tool` rows are not speech: they attach to the reply that follows them. */
export function toHistoryMessages(messages: StoredMessage[]): Message[] {
  const result: Message[] = []
  let pendingTools: ChatToolTrace[] = []
  for (const message of messages) {
    if (message.role === 'tool') {
      const trace = parseToolTrace(message.id, message.content)
      if (trace) pendingTools.push(trace)
      continue
    }
    if (message.role !== 'user' && message.role !== 'assistant' && message.role !== 'system') continue
    const bubble = message as Message
    if (bubble.role === 'assistant') {
      const tools = pendingTools.length > 0 ? { tools: pendingTools } : {}
      result.push({ ...bubble, content: stripActionTags(bubble.content), ...tools })
    } else {
      result.push(bubble)
    }
    pendingTools = []
  }
  return result
}

export function downloadBlob(blob: Blob, extension: string) {
  downloadBlobAs(blob, `mika-chat-${Date.now()}.${extension}`)
}

export function historyToMarkdown(history: Message[], t: ReturnType<typeof useI18n>['t'], locale: string): string {
  const lines = history.map((m) => {
    const role = m.role === 'user' ? `**${t('shell.history.roleUser')}**` : '**Mika**'
    const date = new Date(m.timestamp).toLocaleString(locale)
    return `### ${role} _( ${date} )_\n${m.content}\n`
  })
  const md = `# ${t('shell.history.title')} - Mika\n\n${lines.join('---\n\n')}`
  return md
}
