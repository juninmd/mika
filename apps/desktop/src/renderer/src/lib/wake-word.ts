// Wake word as a transcript gate: while enabled, speech that does not address Mika is dropped before it
// becomes a turn. The match runs on text the local STT already produced, so no extra detector is added.
export type WakeDecision = { action: 'drop' } | { action: 'wake' } | { action: 'send'; text: string }

const GREETINGS = new Set(['ei', 'hey', 'hei', 'oi', 'ok', 'ola', 'opa'])
const TOKEN = /[\p{L}\p{N}]+/gu
const LEADING_PUNCTUATION = /^[\s,.!?:;-]+/

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Token = { folded: string; end: number }

function tokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((m) => ({ folded: fold(m[0]), end: (m.index ?? 0) + m[0].length }))
}

export function decideWake(input: {
  text: string
  word: string
  engagedAt: number | null
  now: number
  windowMs: number
}): WakeDecision {
  const wanted = fold(input.word.trim())
  const found = wanted ? tokens(input.text) : []
  const at = found.findIndex((token) => token.folded === wanted)
  if (at === -1) {
    const engaged = input.engagedAt !== null && input.now - input.engagedAt <= input.windowMs
    return engaged ? { action: 'send', text: input.text } : { action: 'drop' }
  }
  const opensTheSentence = at === 0 || (at === 1 && GREETINGS.has(found[0].folded))
  if (!opensTheSentence) return { action: 'send', text: input.text }
  const rest = input.text.slice(found[at].end).replace(LEADING_PUNCTUATION, '')
  return rest ? { action: 'send', text: rest } : { action: 'wake' }
}
