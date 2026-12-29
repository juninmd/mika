export type ToolDetail = {
  kind: 'json' | 'text'
  /** Pretty-printed when the stored summary parses as JSON; otherwise the stored text as-is. */
  text: string
  /** Legacy rows were truncated by the backend at 160 chars and end in an ellipsis. */
  truncated: boolean
}

const TRUNCATED_JSON = /(?:…|\.\.\.)$/

const JSON_TOKEN = /"(?:\\.|[^"\\])*"|["{}[\]]/g

/** Missing closing brackets for a prefix, or null when the prefix cuts through a string or stack. */
function missingClosers(candidate: string): string | null {
  const stack: string[] = []
  for (const match of candidate.matchAll(JSON_TOKEN)) {
    const token = match[0]
    if (token === '"') return null
    if (token === '{') stack.push('}')
    else if (token === '[') stack.push(']')
    else if ((token === '}' || token === ']') && stack.pop() !== token) return null
  }
  return stack.reverse().join('')
}

/** Closes a complete JSON prefix; returns null while the cut still splits a string or structure. */
function parseClosedPrefix(candidate: string): unknown {
  const closers = missingClosers(candidate)
  if (closers === null) return null
  const trimmed = candidate.replace(/[,:\s]+$/, '')
  if (!trimmed) return null
  try {
    return JSON.parse(trimmed + closers)
  } catch {
    return null
  }
}

/** Recovers the largest parseable object/array prefix from a summary truncated mid-token. */
export function repairTruncatedJson(raw: string): unknown {
  const prefix = raw.trim().replace(TRUNCATED_JSON, '')
  for (let cut = prefix.length; cut > 0; cut -= 1) {
    const parsed = parseClosedPrefix(prefix.slice(0, cut))
    if (parsed !== null && parsed !== undefined) return parsed
  }
  return null
}

/**
 * Stored tool summaries are untrusted display text: old `chat.db` rows hold a 160-char minified
 * JSON blob truncated mid-token. Parse what we can so the UI can pretty-print it; a truncated JSON
 * prefix that cannot be repaired stays raw but is still treated as JSON so it renders in a
 * non-wrapping scrollable block.
 */
export function formatToolDetail(raw: string): ToolDetail {
  const trimmed = raw.trim()
  if (!trimmed) return { kind: 'text', text: '', truncated: false }
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return { kind: 'text', text: trimmed, truncated: false }
  }
  try {
    return { kind: 'json', text: JSON.stringify(JSON.parse(trimmed), null, 2), truncated: false }
  } catch {
    if (!TRUNCATED_JSON.test(trimmed)) return { kind: 'text', text: trimmed, truncated: false }
    const repaired = repairTruncatedJson(trimmed)
    if (repaired !== null) {
      return { kind: 'json', text: `${JSON.stringify(repaired, null, 2)}\n…`, truncated: true }
    }
    return { kind: 'json', text: trimmed, truncated: true }
  }
}
