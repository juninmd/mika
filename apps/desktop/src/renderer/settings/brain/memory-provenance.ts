import type { TranslationDict } from '@mika/sdk/i18n'
import { type MapNode, type MapNodeData, type MemoryMap, normalizeName } from './memory-map'
import type { LearnedFact } from './memory-types'

export type ProvenanceOrigin = 'conversation' | 'manual' | 'vision' | 'gamer' | 'consolidated' | 'social'

export const ORIGINS: readonly ProvenanceOrigin[] = [
  'conversation',
  'manual',
  'vision',
  'gamer',
  'consolidated',
  'social',
]

export const LABEL_KEY: Record<ProvenanceOrigin, keyof TranslationDict> = {
  conversation: 'settings.memory.map.provenance.origin.conversation',
  manual: 'settings.memory.map.provenance.origin.manual',
  vision: 'settings.memory.map.provenance.origin.vision',
  gamer: 'settings.memory.map.provenance.origin.gamer',
  consolidated: 'settings.memory.map.provenance.origin.consolidated',
  social: 'settings.memory.map.provenance.origin.social',
}

/** Semantic fill tokens only (no literal colors): one dot per memory origin. */
const TONE: Record<ProvenanceOrigin, string> = {
  conversation: 'fill-info',
  manual: 'fill-accent',
  vision: 'fill-ok',
  gamer: 'fill-warn',
  consolidated: 'fill-text-muted',
  social: 'fill-text-main',
}

export const toneOf = (origin: ProvenanceOrigin): string => TONE[origin]

/** Parses `EpisodicMemory.metadata` without ever trusting or leaking arbitrary JSON into labels. */
export function parseEpisodeSource(metadata?: string): string | null {
  if (!metadata) return null
  try {
    const parsed: unknown = JSON.parse(metadata)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const source = (parsed as Record<string, unknown>).source
    if (typeof source !== 'string') return null
    const trimmed = source.trim()
    return trimmed.length > 0 ? trimmed : null
  } catch {
    return null
  }
}

function episodeOrigin(metadata?: string): ProvenanceOrigin {
  const source = parseEpisodeSource(metadata)?.toLowerCase()
  if (source === 'vision') return 'vision'
  if (source === 'gamer' || source === 'minigame') return 'gamer'
  if (source === 'memory:consolidation' || source === 'consolidation' || source === 'consolidated') {
    return 'consolidated'
  }
  return 'conversation'
}

export function originOf(data: MapNodeData): ProvenanceOrigin {
  switch (data.kind) {
    case 'fact':
      return data.fact.sourceTurnId?.trim() ? 'conversation' : 'manual'
    case 'episode':
      return episodeOrigin(data.memory.metadata)
    default:
      return 'social'
  }
}

export function isSuperseded(fact: LearnedFact): boolean {
  return fact.active === false || Boolean(fact.supersededBy)
}

export type ReplacementChain = {
  replaced: LearnedFact[]
  replacedBy: LearnedFact | null
  replacedById?: string
}

export function replacementChain(facts: LearnedFact[], id: string): ReplacementChain {
  const byId = new Map(facts.map((fact) => [fact.id, fact]))
  const current = byId.get(id)
  const targetId = current?.supersededBy === id ? undefined : current?.supersededBy
  return {
    replaced: facts.filter((fact) => fact.id !== id && fact.supersededBy === id),
    replacedBy: targetId ? (byId.get(targetId) ?? null) : null,
    replacedById: targetId,
  }
}

function chainLinks(facts: LearnedFact[]): Map<string, string[]> {
  const links = new Map<string, string[]>()
  const link = (from: string, to: string) => links.set(from, [...(links.get(from) ?? []), to])
  for (const fact of facts) {
    if (!fact.supersededBy) continue
    link(fact.id, fact.supersededBy)
    link(fact.supersededBy, fact.id)
  }
  return links
}

/** Walks both directions of a supersession chain once, tolerating cycles and missing targets. */
export function chainRelatedFacts(facts: LearnedFact[], id: string): LearnedFact[] {
  const byId = new Map(facts.map((fact) => [fact.id, fact]))
  const links = chainLinks(facts)
  const seen = new Set<string>([id])
  const out: LearnedFact[] = []
  const queue = [id]
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) continue
    for (const next of links.get(current) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      const fact = byId.get(next)
      if (!fact) continue
      out.push(fact)
      queue.push(next)
    }
  }
  return out
}

export function matchesOrigin(map: MemoryMap, origin: ProvenanceOrigin | 'all'): ReadonlySet<string> {
  if (origin === 'all') return new Set(map.nodes.map((node) => node.id))
  return new Set(map.nodes.filter((node) => originOf(node.data) === origin).map((node) => node.id))
}

export function searchTextOf(node: MapNode, labelOf?: (origin: ProvenanceOrigin) => string): string {
  const origin = originOf(node.data)
  const parts = [node.id, node.label, origin, labelOf?.(origin) ?? '']
  const data = node.data
  if (data.kind === 'fact') {
    const fact = data.fact
    parts.push(
      fact.id,
      fact.subject,
      fact.fact,
      fact.sourceTurnId ?? '',
      fact.supersededBy ?? '',
      isSuperseded(fact) ? 'superseded' : 'active',
    )
  } else if (data.kind === 'episode') {
    const memory = data.memory
    parts.push(memory.id, memory.content, memory.type, parseEpisodeSource(memory.metadata) ?? '')
  } else if (data.kind === 'person') {
    parts.push(data.name, ...data.aliases, ...data.notes)
  } else if (data.kind === 'branch') {
    parts.push(data.branch, String(data.shown), String(data.total))
  }
  return parts.filter(Boolean).join(' ')
}

export function matchesQuery(node: MapNode, query: string, labelOf?: (origin: ProvenanceOrigin) => string): boolean {
  const normalized = normalizeName(query)
  if (!normalized) return true
  return normalizeName(searchTextOf(node, labelOf)).includes(normalized)
}

export function matchingIds(
  map: MemoryMap,
  query: string,
  labelOf?: (origin: ProvenanceOrigin) => string,
): ReadonlySet<string> {
  return new Set(map.nodes.filter((node) => matchesQuery(node, query, labelOf)).map((node) => node.id))
}

/** Graph neighbours plus supersession-chain members that are visible on the current map. */
export function relatedNodes(map: MemoryMap, nodeId: string, facts: LearnedFact[] = []): MapNode[] {
  const ids = new Set<string>()
  for (const edge of map.edges) {
    if (edge.from === nodeId) ids.add(edge.to)
    if (edge.to === nodeId) ids.add(edge.from)
  }
  const node = map.nodes.find((candidate) => candidate.id === nodeId)
  if (node?.data.kind === 'fact') {
    for (const fact of chainRelatedFacts(facts, node.data.fact.id)) ids.add(`fact:${fact.id}`)
  }
  ids.delete(nodeId)
  return map.nodes.filter((candidate) => ids.has(candidate.id))
}
