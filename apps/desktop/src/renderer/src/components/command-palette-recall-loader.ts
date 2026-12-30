import type { ElectronShellApi } from '../../../shared/electron-api-types'
import { callPluginRpc, unwrapRpcData } from '../lib/plugin-rpc'
import { withTimeout } from './chat-history-panel-utils'
import type { RecallConversation, RecallMemory, RecallPerson, RecallSources } from './command-palette-recall'

const SHOWN_ROLES = new Set(['user', 'assistant', 'system', 'user-unanswered'])
const RECALL_FETCH_TIMEOUT_MS = 5_000

async function loadConversations(eAPI: ElectronShellApi | undefined): Promise<RecallConversation[]> {
  try {
    const result = await withTimeout(
      eAPI?.runtime?.searchChatSessions?.() ?? Promise.resolve({ messages: [] }),
      RECALL_FETCH_TIMEOUT_MS,
    )
    if (!result || !Array.isArray(result.messages)) return []
    return result.messages
      .filter((message) => message.content?.trim() && SHOWN_ROLES.has(message.role))
      .map((message) => ({
        id: message.id,
        role: message.role === 'user-unanswered' ? 'user' : message.role,
        content: message.content,
        timestamp: message.timestamp,
        sessionId: message.sessionId,
        sessionTitle: message.sessionTitle,
      }))
  } catch {
    return []
  }
}

async function loadMemories(eAPI: ElectronShellApi | undefined): Promise<RecallMemory[]> {
  try {
    const executeTool = eAPI?.runtime?.executeTool
    if (!executeTool) return []
    const result = await withTimeout(
      executeTool<{ memories?: RecallMemory[] }>('list_memories', { limit: 50 }, 'background'),
      RECALL_FETCH_TIMEOUT_MS,
    )
    if (!result || result.success === false || !Array.isArray(result.data?.memories)) return []
    return result.data.memories.filter((memory) => typeof memory?.content === 'string' && memory.content.trim())
  } catch {
    return []
  }
}

function toPerson(record: Record<string, unknown>): RecallPerson | null {
  if (typeof record.primaryName !== 'string' || !record.primaryName.trim()) return null
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  return {
    id: text(record.id),
    primaryName: record.primaryName,
    type: text(record.type),
    bio: text(record.bio),
    origin: text(record.origin),
    relationToUser: text(record.relationToUser),
    lastSeenAt: typeof record.lastSeenAt === 'number' ? record.lastSeenAt : undefined,
  }
}

async function loadPeople(eAPI: ElectronShellApi | undefined): Promise<RecallPerson[]> {
  try {
    if (!eAPI?.shell?.pluginRpc) return []
    const response = await withTimeout(
      callPluginRpc<unknown>(eAPI, 'mika.person-catalog', 'person_catalog_list', {
        limit: 200,
        sortBy: 'lastSeenAt',
      }),
      RECALL_FETCH_TIMEOUT_MS,
    )
    const people = unwrapRpcData<unknown>(response)
    if (!Array.isArray(people)) return []
    return (people as Array<Record<string, unknown>>)
      .map(toPerson)
      .filter((person): person is RecallPerson => person !== null)
  } catch {
    return []
  }
}

export async function loadRecallSources(eAPI: ElectronShellApi | undefined): Promise<RecallSources> {
  const [conversations, memories, people] = await Promise.all([
    loadConversations(eAPI),
    loadMemories(eAPI),
    loadPeople(eAPI),
  ])
  return { conversations, memories, people }
}
