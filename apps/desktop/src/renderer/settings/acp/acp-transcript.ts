import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import type { AcpTimelineEntry } from '../../src/lib/acp-session-helpers'

export type ToolTimelineEntry = Extract<AcpTimelineEntry, { type: 'tool' }>
export type WorkEntry = Extract<AcpTimelineEntry, { type: 'tool' | 'thought' }>
export type TranscriptBlock =
  | { type: 'work'; id: string; entries: WorkEntry[] }
  | { type: 'entry'; id: string; entry: Exclude<AcpTimelineEntry, WorkEntry> }
export type Turn = { id: string; entries: AcpTimelineEntry[]; blocks: TranscriptBlock[] }

export type ToolFamily = 'read' | 'edit' | 'execute' | 'search' | 'other'

const FAMILY_BY_KIND: Record<string, ToolFamily> = {
  read: 'read',
  edit: 'edit',
  delete: 'edit',
  move: 'edit',
  execute: 'execute',
  search: 'search',
  fetch: 'search',
}

export function toolFamily(kind: string | null | undefined): ToolFamily {
  return (kind && FAMILY_BY_KIND[kind]) || 'other'
}

function toBlocks(entries: AcpTimelineEntry[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = []
  for (const entry of entries) {
    if (entry.type !== 'tool' && entry.type !== 'thought') {
      blocks.push({ type: 'entry', id: entry.id, entry })
      continue
    }
    const last = blocks[blocks.length - 1]
    if (last?.type === 'work') last.entries.push(entry)
    else blocks.push({ type: 'work', id: entry.id, entries: [entry] })
  }
  return blocks
}

/** A turn starts at each user request; what came before the first one (a delegated task) is its own turn. */
export function toTurns(entries: AcpTimelineEntry[]): Turn[] {
  const groups: AcpTimelineEntry[][] = []
  for (const entry of entries) {
    const current = groups[groups.length - 1]
    if (!current || entry.type === 'user') groups.push([entry])
    else current.push(entry)
  }
  return groups.map((group) => ({ id: group[0]?.id ?? '', entries: group, blocks: toBlocks(group) }))
}

export function countFamilies(entries: WorkEntry[]): Array<{ family: ToolFamily; count: number }> {
  const counts = new Map<ToolFamily, number>()
  for (const entry of entries) {
    if (entry.type !== 'tool') continue
    const family = toolFamily(entry.kind)
    counts.set(family, (counts.get(family) ?? 0) + 1)
  }
  return [...counts].map(([family, count]) => ({ family, count }))
}

/** Sessions by project folder, keeping the order they arrive in (most recent first). */
export function groupByProject(sessions: AcpSessionMetadata[]): Array<{ cwd: string; sessions: AcpSessionMetadata[] }> {
  const groups = new Map<string, AcpSessionMetadata[]>()
  for (const session of sessions) {
    const cwd = session.cwd ?? ''
    groups.set(cwd, [...(groups.get(cwd) ?? []), session])
  }
  return [...groups].map(([cwd, items]) => ({ cwd, sessions: items }))
}

export function relativePath(path: string, cwd: string | undefined): string {
  const root = cwd?.replace(/[\\/]+$/, '')
  if (!root || !path.startsWith(root)) return path
  const rest = path.slice(root.length)
  return /^[\\/]/.test(rest) ? rest.slice(1) : path
}
