import type { AcpTimelineEntry } from './acp-session-helpers'
import { toolDiffs } from './acp-tool-content'

export type DiffLine = { kind: 'same' | 'added' | 'removed' | 'skipped'; text: string }
export type FileChange = { path: string; added: number; removed: number; hunks: DiffLine[][] }

/** Above this many cell comparisons the changed block is shown as removed + added instead of aligned. */
const MAX_LCS_CELLS = 250_000
const CONTEXT_LINES = 3

const toLines = (text: string): string[] =>
  text === '' ? [] : text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
const as = (kind: DiffLine['kind'], lines: string[]): DiffLine[] => lines.map((text) => ({ kind, text }))

function commonPrefix(a: string[], b: string[]): number {
  let size = 0
  while (size < a.length && size < b.length && a[size] === b[size]) size += 1
  return size
}

function lcsTable(a: string[], b: string[]): Uint32Array {
  const width = b.length + 1
  const table = new Uint32Array((a.length + 1) * width)
  const at = (i: number, j: number) => table[i * width + j] ?? 0
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
    }
  }
  return table
}

function alignChanged(a: string[], b: string[]): DiffLine[] {
  if (a.length * b.length > MAX_LCS_CELLS) return [...as('removed', a), ...as('added', b)]
  const table = lcsTable(a, b)
  const width = b.length + 1
  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'same', text: a[i] ?? '' })
      i += 1
      j += 1
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
      lines.push({ kind: 'removed', text: a[i++] ?? '' })
    } else {
      lines.push({ kind: 'added', text: b[j++] ?? '' })
    }
  }
  return [...lines, ...as('removed', a.slice(i)), ...as('added', b.slice(j))]
}

export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = toLines(oldText)
  const b = toLines(newText)
  const head = commonPrefix(a, b)
  const tail = commonPrefix(a.slice(head).reverse(), b.slice(head).reverse())
  return [
    ...as('same', a.slice(0, head)),
    ...alignChanged(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
    ...as('same', a.slice(a.length - tail)),
  ]
}

/** Keeps a few unchanged lines around each change; a longer unchanged run becomes one `skipped` line with its size. */
export function collapseUnchanged(lines: DiffLine[]): DiffLine[] {
  const near = new Set<number>()
  lines.forEach((line, index) => {
    if (line.kind === 'same') return
    for (let i = index - CONTEXT_LINES; i <= index + CONTEXT_LINES; i += 1) near.add(i)
  })
  const result: DiffLine[] = []
  let skipped = 0
  const flush = () => {
    if (skipped > 0) result.push({ kind: 'skipped', text: String(skipped) })
    skipped = 0
  }
  lines.forEach((line, index) => {
    if (!near.has(index)) {
      skipped += 1
      return
    }
    flush()
    result.push(line)
  })
  flush()
  return result
}

/** Files the agent really changed: a proposed edit that was refused or failed never reached the disk. */
export function fileChanges(entries: AcpTimelineEntry[]): FileChange[] {
  const byPath = new Map<string, FileChange>()
  for (const entry of entries) {
    if (entry.type !== 'tool' || entry.status !== 'completed') continue
    for (const diff of toolDiffs(entry.content)) {
      const lines = lineDiff(diff.oldText, diff.newText)
      const change = byPath.get(diff.path) ?? { path: diff.path, added: 0, removed: 0, hunks: [] }
      change.added += lines.filter((line) => line.kind === 'added').length
      change.removed += lines.filter((line) => line.kind === 'removed').length
      change.hunks.push(collapseUnchanged(lines))
      byPath.set(diff.path, change)
    }
  }
  return [...byPath.values()]
}

export function changeTotals(changes: FileChange[]): { added: number; removed: number } {
  return changes.reduce(
    (total, change) => ({ added: total.added + change.added, removed: total.removed + change.removed }),
    { added: 0, removed: 0 },
  )
}
