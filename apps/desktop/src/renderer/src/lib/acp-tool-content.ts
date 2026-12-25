export type AcpToolDiff = { path: string; oldText: string; newText: string }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const toBlocks = (content: unknown): unknown[] => {
  if (content === null || content === undefined || content === '') return []
  return Array.isArray(content) ? content : [content]
}

const isDiffBlock = (block: unknown): block is Record<string, unknown> =>
  isRecord(block) && block.type === 'diff' && typeof block.path === 'string'

/** File edits inside an ACP tool call's `content`; `oldText` is absent when the file is new. */
export function toolDiffs(content: unknown): AcpToolDiff[] {
  return toBlocks(content)
    .filter(isDiffBlock)
    .map((block) => ({
      path: String(block.path),
      oldText: typeof block.oldText === 'string' ? block.oldText : '',
      newText: typeof block.newText === 'string' ? block.newText : '',
    }))
}

/**
 * An update replaces the tool's content, but harnesses send the diff with the call and only the
 * command output with the result; without this the edit vanished from the screen once it finished.
 */
export function mergeToolContent(previous: unknown, next: unknown): unknown {
  if (next === null || next === undefined) return previous
  const kept = toBlocks(previous).filter(isDiffBlock)
  if (kept.length === 0 || toolDiffs(next).length > 0) return next
  return [...kept, ...toBlocks(next)]
}
