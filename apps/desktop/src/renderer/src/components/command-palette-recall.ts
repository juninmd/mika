import type { TranslationDict } from '@mika/sdk/i18n'
import { formatRelativeTime } from '@mika/sdk/utils/time-format'
import { foldForSearch } from '@mika/sdk-ui'
import { Brain, MessageSquareText, Users } from 'lucide-react'
import type { PaletteItem } from './command-palette-items'

export type RecallConversation = {
  id: string
  role: string
  content: string
  timestamp: number
  /** Conversation that owns the message (shown as a hit label and used to jump there). */
  sessionId?: string
  sessionTitle?: string
}

export type RecallMemory = {
  id: string
  content: string
  type?: string
  timestamp: number
}

export type RecallPerson = {
  id?: string
  primaryName: string
  type?: string
  bio?: string
  origin?: string
  relationToUser?: string
  lastSeenAt?: number
}

export type RecallSources = {
  conversations: RecallConversation[]
  memories: RecallMemory[]
  people: RecallPerson[]
}

export const EMPTY_RECALL_SOURCES: RecallSources = { conversations: [], memories: [], people: [] }

export const RECALL_MIN_QUERY = 2
export const RECALL_GROUP_LIMIT = 6

export interface RecallDeps {
  t: (key: keyof TranslationDict) => string
  onOpenHistory: (query: string, messageId?: string, sessionId?: string) => void
  onOpenPerson: (person: RecallPerson) => void
}

type Translate = RecallDeps['t']

const PERSON_TYPE_KEY: Record<string, keyof TranslationDict> = {
  real_person: 'settings.personCatalog.type.realPerson',
  fictional_character: 'settings.personCatalog.type.fictionalCharacter',
  organization: 'settings.personCatalog.type.organization',
  pet: 'settings.personCatalog.type.pet',
  politician: 'settings.personCatalog.type.politician',
  journalist: 'settings.personCatalog.type.journalist',
  influencer: 'settings.personCatalog.type.influencer',
  athlete: 'settings.personCatalog.type.athlete',
  singer: 'settings.personCatalog.type.singer',
  streamer: 'settings.personCatalog.type.streamer',
  movie: 'settings.personCatalog.type.movie',
  series: 'settings.personCatalog.type.series',
  historical: 'settings.personCatalog.type.historical',
  author: 'settings.personCatalog.type.author',
  comedian: 'settings.personCatalog.type.comedian',
  book: 'settings.personCatalog.type.book',
  vtuber: 'settings.personCatalog.type.vtuber',
  game: 'settings.personCatalog.type.game',
  anime: 'settings.personCatalog.type.anime',
  other: 'settings.personCatalog.type.other',
}

export function compactText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function roleLabel(role: string, t: Translate): string {
  if (role === 'assistant') return t('shell.history.roleMika')
  if (role === 'system') return t('shell.history.roleSystem')
  return t('shell.history.roleUser')
}

function personTypeLabel(t: Translate, type?: string): string {
  if (!type) return ''
  const key = PERSON_TYPE_KEY[type]
  return key ? t(key) : type.replace(/_/g, ' ')
}

type Match = { rank: number; index: number }

function matchOf(query: string, text: string): Match | null {
  const needle = foldForSearch(query.trim())
  if (!needle) return null
  const folded = foldForSearch(text)
  const index = folded.indexOf(needle)
  if (index < 0) return null
  if (index === 0) return { rank: 3, index }
  const wordBoundary = /[\s\p{P}\p{S}]/u.test(folded[index - 1] ?? '')
  return { rank: wordBoundary ? 2 : 1, index }
}

function bestMatch(query: string, texts: Array<string | undefined>): Match | null {
  let best: Match | null = null
  for (const text of texts) {
    if (!text) continue
    const match = matchOf(query, text)
    if (!match) continue
    if (!best || match.rank > best.rank || (match.rank === best.rank && match.index < best.index)) best = match
  }
  return best
}

function compareMatches(a: { match: Match; timestamp: number }, b: { match: Match; timestamp: number }): number {
  if (a.match.rank !== b.match.rank) return b.match.rank - a.match.rank
  if (a.match.index !== b.match.index) return a.match.index - b.match.index
  return b.timestamp - a.timestamp
}

/** Snippet from a conversation memory to jump to it in history: the matching line without the speaker label. */
export function memoryJumpQuery(content: string, query: string): string {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:User|Mika|System):\s*/i, '').trim())
    .filter(Boolean)
  const needle = foldForSearch(query.trim())
  const hit = needle ? lines.find((line) => foldForSearch(line).includes(needle)) : undefined
  const source = compactText(hit ?? lines[0] ?? content)
  const maxLength = 140
  if (!needle || source.length <= maxLength || needle.length >= maxLength) return source
  const index = foldForSearch(source).indexOf(needle)
  if (index < 0) return source.slice(0, maxLength).trim()
  const start = Math.max(0, index - Math.floor((maxLength - needle.length) / 2))
  return source.slice(start, start + maxLength).trim()
}

function conversationItems(sources: RecallSources, query: string, deps: RecallDeps): PaletteItem[] {
  const needle = query.trim()
  return sources.conversations
    .map((entry) => ({ entry, match: matchOf(needle, entry.content) }))
    .filter(
      (row): row is { entry: RecallConversation; match: Match } => row.match !== null && !!row.entry.content.trim(),
    )
    .sort((a, b) =>
      compareMatches(
        { match: a.match, timestamp: a.entry.timestamp },
        { match: b.match, timestamp: b.entry.timestamp },
      ),
    )
    .slice(0, RECALL_GROUP_LIMIT)
    .map(({ entry }) => {
      const stamp = formatRelativeTime(entry.timestamp, deps.t)
      const description = [entry.sessionTitle, roleLabel(entry.role, deps.t), stamp].filter(Boolean).join(' · ')
      return {
        id: `recall-conversation:${entry.id}`,
        label: compactText(entry.content),
        description,
        icon: MessageSquareText,
        group: deps.t('shell.palette.recall.conversations'),
        onSelect: () => deps.onOpenHistory(needle, entry.id, entry.sessionId),
      }
    })
}

function memoryItems(sources: RecallSources, query: string, deps: RecallDeps): PaletteItem[] {
  const needle = query.trim()
  return sources.memories
    .map((entry) => ({ entry, match: matchOf(needle, entry.content) }))
    .filter((row): row is { entry: RecallMemory; match: Match } => row.match !== null && !!row.entry.content.trim())
    .sort((a, b) =>
      compareMatches(
        { match: a.match, timestamp: a.entry.timestamp },
        { match: b.match, timestamp: b.entry.timestamp },
      ),
    )
    .slice(0, RECALL_GROUP_LIMIT)
    .map(({ entry }) => ({
      id: `recall-memory:${entry.id}`,
      label: compactText(entry.content),
      description: formatRelativeTime(entry.timestamp, deps.t),
      icon: Brain,
      group: deps.t('shell.palette.recall.memories'),
      onSelect: () => deps.onOpenHistory(memoryJumpQuery(entry.content, needle)),
    }))
}

function personItems(sources: RecallSources, query: string, deps: RecallDeps): PaletteItem[] {
  const needle = query.trim()
  return sources.people
    .map((person) => ({
      person,
      match: bestMatch(needle, [person.primaryName, person.bio, person.origin, person.relationToUser]),
    }))
    .filter(
      (row): row is { person: RecallPerson; match: Match } => row.match !== null && !!row.person.primaryName.trim(),
    )
    .sort((a, b) =>
      compareMatches(
        { match: a.match, timestamp: a.person.lastSeenAt ?? 0 },
        { match: b.match, timestamp: b.person.lastSeenAt ?? 0 },
      ),
    )
    .slice(0, RECALL_GROUP_LIMIT)
    .map(({ person }) => {
      const parts = [
        personTypeLabel(deps.t, person.type),
        person.relationToUser,
        person.origin ?? person.bio,
        formatRelativeTime(person.lastSeenAt ?? 0, deps.t),
      ]
        .map((part) => (part ? compactText(part) : ''))
        .filter(Boolean)
      return {
        id: `recall-person:${person.id ?? person.primaryName}`,
        label: compactText(person.primaryName),
        description: parts.slice(0, 3).join(' · '),
        icon: Users,
        group: deps.t('shell.palette.recall.people'),
        onSelect: () => deps.onOpenPerson(person),
      }
    })
}

export function buildRecallGroups(
  sources: RecallSources,
  query: string,
  deps: RecallDeps,
): Array<{ group: string; items: PaletteItem[] }> {
  if (query.trim().length < RECALL_MIN_QUERY) return []
  const groups = [
    { group: deps.t('shell.palette.recall.conversations'), items: conversationItems(sources, query, deps) },
    { group: deps.t('shell.palette.recall.memories'), items: memoryItems(sources, query, deps) },
    { group: deps.t('shell.palette.recall.people'), items: personItems(sources, query, deps) },
  ]
  return groups.filter((entry) => entry.items.length > 0)
}
