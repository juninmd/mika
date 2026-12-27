import { VTUBER_EXPRESSIONS, type VTuberExpression } from '@mika/sdk/contracts'

// Mirrors the Rust regex in speech_text.rs that strips these for TTS. Emotion/action tags
// (`<|SMUG|>`, `<|TAG:0.5|>`, legacy `[TAG]`) drive the avatar through `ReplyPerformance`
// and the `onAvatarExpression` event, so stripping them here is display-only cleanup.
// `[TAG]` stays uppercase-only and only the spaces right after a tag are eaten: replies carry code
// (`arr[i]`, indentation, blank lines) that a looser pattern would mangle.
// Hyphens: body actions are named `throw-tomato`, `six-seven`.
const ACTION_TAG_PATTERN = /(?:<\|[a-zA-Z][a-zA-Z0-9_-]*(?::[\d.]+)?\|>|\[[A-Z][A-Z0-9_-]*(?::[\d.]+)?\])[ \t]*/g

export const stripActionTags = (text: string) => text.replace(ACTION_TAG_PATTERN, '').trimStart()

// Streaming can split a tag across two chunks (`<|SM` + `UG|>`), so callers must run this over
// the full accumulated text on every flush, never per chunk in isolation.
export const sanitizeStreamBatch = stripActionTags

const KNOWN_EXPRESSIONS: ReadonlySet<string> = new Set(VTUBER_EXPRESSIONS)
const OPENING_TAG = /^\s*(?:<\|([a-zA-Z][\w-]*)(?::([\d.]+))?\|>|\[([A-Z][A-Z0-9_-]*)(?::([\d.]+))?\])/
/** A tag longer than this never closed: the reply simply did not open with one. */
const TAG_SCAN_LIMIT = 64

export interface AvatarTag {
  expression: VTuberExpression
  intensity: number
}

/** A stretch of the reply and the pose that opens it. */
export interface AvatarBeat {
  tag: AvatarTag
  text: string
}

/** Every mood change of a reply, in order. Tags the avatar does not know open nothing. */
export function avatarBeats(text: string): AvatarBeat[] {
  const beats: AvatarBeat[] = []
  let from = 0
  let tags = ''
  const close = (until: number) => {
    const tag = leadingAvatarTag(tags)
    if (tag && tag !== 'pending') beats.push({ tag, text: text.slice(from, until).trim() })
  }
  for (const match of text.matchAll(ACTION_TAG_PATTERN)) {
    // `[DISCORD](https://…)` is a link.
    if (match[0].startsWith('[') && text[match.index + match[0].length] === '(') continue
    if (text.slice(from, match.index).trim() !== '') {
      close(match.index)
      tags = ''
    }
    tags += match[0]
    from = match.index + match[0].length
  }
  close(text.length)
  return beats
}

/** Could the rest still grow into a tag once more of the stream arrives? */
function mayStillBeTag(rest: string): boolean {
  const head = rest.trimStart()
  if (head === '') return true
  if (head.length > TAG_SCAN_LIMIT) return false
  return /^(?:<(?:\|[\w:.-]*)?|\[[A-Z0-9_:.-]*)$/.test(head)
}

/**
 * The avatar pose the reply opens with (`<|WAVE|> Oi!` → wave): system-tail.md makes the model start
 * every reply with one. Walks the opening run of tags and returns the first the avatar knows;
 * `'pending'` while a streamed tag may still be completing, `null` once the reply plainly has none.
 */
export function leadingAvatarTag(text: string): AvatarTag | 'pending' | null {
  let rest = text
  for (let match = OPENING_TAG.exec(rest); match; match = OPENING_TAG.exec(rest)) {
    const name = (match[1] ?? match[3]).toLowerCase().replaceAll('_', '-')
    if (KNOWN_EXPRESSIONS.has(name)) {
      const raw = Number(match[2] ?? match[4] ?? 1)
      return {
        expression: name as VTuberExpression,
        intensity: Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 1,
      }
    }
    rest = rest.slice(match[0].length)
  }
  return mayStillBeTag(rest) ? 'pending' : null
}
