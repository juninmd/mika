// Hand-rolled fence parser — no markdown dependency. Covers exactly what the chat surfaces need:
// **bold**, fenced ```lang blocks and inline `code` spans (WORK PACKAGE 6 — the model can now execute code
// via the `code` tool, and its reply must render as real code, not raw backticks — see the
// speech-bubble/chat-history smoke defect this closes).

export type InlineNode = { type: 'text' | 'code' | 'strong'; value: string }

export type FencedBlock =
  { type: 'text'; nodes: InlineNode[] } | { type: 'code-block'; lang: string | null; code: string }

const FENCE = '```'
// Lang tags are short bare identifiers (js, ts, python, c++) — anything else on the fence's first
// line is treated as part of the code itself, not a tag (lenient: LLM output isn't always spec-correct).
const LANG_TAG_RE = /^[a-zA-Z0-9_+-]{1,20}$/
// Code first: `**` inside a code span is code (`2 ** 3`). Bold needs text glued to both markers, on one line.
const INLINE_RE = /`([^`\n]+)`|\*\*(?=\S)([^\n]+?)(?<=\S)\*\*/g

function splitLangAndCode(raw: string): { lang: string | null; code: string } {
  const newlineIdx = raw.indexOf('\n')
  if (newlineIdx === -1) return { lang: null, code: raw }
  const candidate = raw.slice(0, newlineIdx).trim()
  // An empty opening line (fence on its own line, no tag) is still a line terminator to strip —
  // only a NON-empty, invalid candidate means the "first line" is actual code, not a tag attempt.
  if (!candidate) return { lang: null, code: raw.slice(newlineIdx + 1) }
  if (LANG_TAG_RE.test(candidate)) return { lang: candidate, code: raw.slice(newlineIdx + 1) }
  return { lang: null, code: raw }
}

function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_RE)) {
    const index = match.index ?? 0
    if (index > last) nodes.push({ type: 'text', value: text.slice(last, index) })
    nodes.push(match[1] ? { type: 'code', value: match[1] } : { type: 'strong', value: match[2] ?? '' })
    last = index + match[0].length
  }
  // Also fires when there was no match at all — a single text node carrying the whole string.
  if (last < text.length || nodes.length === 0) nodes.push({ type: 'text', value: text.slice(last) })
  return nodes
}

const ESCAPED_RE = /\\([*_`#[\]<>\\])/g
// Private-use characters stand for the escaped ones while the text is parsed: no marker matches them.
const HIDDEN = 0xe000
const HIDDEN_RE = /[\ue000-\ue07f]/g

const hideEscaped = (text: string) =>
  text.replace(HIDDEN_RE, '').replace(ESCAPED_RE, (_, char: string) => String.fromCharCode(HIDDEN + char.charCodeAt(0)))
const showEscaped = (text: string, before = '') =>
  text.replace(HIDDEN_RE, (char) => before + String.fromCharCode(char.charCodeAt(0) - HIDDEN))

/** Inside code a backslash is code, and comes back with the character. */
function withEscapes(block: FencedBlock): FencedBlock {
  if (block.type === 'code-block') return { ...block, code: showEscaped(block.code, '\\') }
  return {
    ...block,
    nodes: block.nodes.map((node) => ({ ...node, value: showEscaped(node.value, node.type === 'code' ? '\\' : '') })),
  }
}

/**
 * Splits `input` into text/code-block segments. An unterminated trailing fence (the LLM is still
 * streaming the block) still becomes a code block instead of leaking raw backticks mid-stream.
 * `escapes`: `\*` is an asterisk. Off in the chat, where a backslash is often a Windows path.
 */
export function parseFencedContent(input: string, { escapes = false } = {}): FencedBlock[] {
  return escapes ? splitFences(hideEscaped(input)).map(withEscapes) : splitFences(input)
}

function splitFences(input: string): FencedBlock[] {
  const blocks: FencedBlock[] = []
  let cursor = 0

  while (cursor < input.length) {
    const fenceStart = input.indexOf(FENCE, cursor)
    if (fenceStart === -1) {
      blocks.push({ type: 'text', nodes: parseInline(input.slice(cursor)) })
      break
    }
    if (fenceStart > cursor) {
      blocks.push({ type: 'text', nodes: parseInline(input.slice(cursor, fenceStart)) })
    }

    const afterOpen = fenceStart + FENCE.length
    const fenceEnd = input.indexOf(FENCE, afterOpen)
    if (fenceEnd === -1) {
      const { lang, code } = splitLangAndCode(input.slice(afterOpen))
      blocks.push({ type: 'code-block', lang, code })
      break
    }

    const { lang, code } = splitLangAndCode(input.slice(afterOpen, fenceEnd))
    blocks.push({ type: 'code-block', lang, code: code.endsWith('\n') ? code.slice(0, -1) : code })
    cursor = fenceEnd + FENCE.length
  }

  return blocks
}
