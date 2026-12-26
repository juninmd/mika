import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import type { AcpTimelineEntry } from '../../src/lib/acp-session-helpers'
import { type ToolFamily, type ToolTimelineEntry, toolFamily } from '../../src/lib/acp-step'

export type WorkEntry = Extract<AcpTimelineEntry, { type: 'tool' | 'thought' }>
export type TranscriptBlock =
  | { type: 'work'; id: string; entries: WorkEntry[] }
  | { type: 'entry'; id: string; entry: Exclude<AcpTimelineEntry, WorkEntry> }
/** What the agent thought and the tools it used right after: one step of its plan. */
export type Stage = { id: string; thought: string; tools: ToolTimelineEntry[] }
export type Turn = { id: string; entries: AcpTimelineEntry[]; blocks: TranscriptBlock[] }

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

export function toStages(entries: WorkEntry[]): Stage[] {
  const stages: Stage[] = []
  for (const entry of entries) {
    const last = stages[stages.length - 1]
    if (entry.type === 'thought') stages.push({ id: entry.id, thought: entry.text, tools: [] })
    else if (last) last.tools.push(entry)
    else stages.push({ id: entry.id, thought: '', tools: [entry] })
  }
  return stages
}

/** First sentence of a thought, without the Markdown some models open it with. */
export function headline(thought: string): string {
  const line = thought.split('\n').find((item) => item.trim()) ?? ''
  const plain = line.replace(/[*#`]+/g, '').trim()
  return /^.+?[.!?](?=\s)/.exec(plain)?.[0] ?? plain
}

/** The call the agent is waiting on right now. */
export function runningTool(entries: AcpTimelineEntry[]): ToolTimelineEntry | undefined {
  const last = entries[entries.length - 1]
  return last?.type === 'tool' && (last.status === 'pending' || last.status === 'in_progress') ? last : undefined
}

export function countFamilies(tools: ToolTimelineEntry[]): Array<{ family: ToolFamily; count: number }> {
  const counts = new Map<ToolFamily, number>()
  for (const tool of tools) {
    const family = toolFamily(tool.kind)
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
