// Wake word as a transcript gate: while enabled, speech that does not address Mika is dropped before it
// becomes a turn. The match runs on text the local STT already produced, so no extra detector is added.
export type WakeDecision = { action: 'drop' } | { action: 'wake' } | { action: 'send'; text: string }

const GREETINGS = new Set(['ei', 'hey', 'hei', 'oi', 'ok', 'ola', 'opa'])
const TOKEN = /[\p{L}\p{N}]+/gu
const LEADING_PUNCTUATION = /^[\s,.!?:;、。！？-]+/
const SPACELESS_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Token = { text: string; folded: string; start: number; end: number }

function tokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((m) => {
    const start = m.index ?? 0
    return { text: m[0], folded: fold(m[0]), start, end: start + m[0].length }
  })
}

/** The configured name as one folded run: "Mika-chan" and "Mika Chan" are "mikachan". A greeting typed
 * into the field ("Ei Mika") is dropped, since the sentence may already open with one. */
function wantedRun(word: string): string {
  const parts = tokens(word).map((token) => token.folded)
  if (parts.length > 1 && GREETINGS.has(parts[0])) parts.shift()
  return parts.join('')
}

type NameMatch = { opensSentence: boolean; end: number }

const opensAt = (found: Token[], at: number) => at === 0 || (at === 1 && GREETINGS.has(found[0].folded))

/** Japanese and Chinese put no space around a name, so there the token only has to contain it. */
function matchInsideToken(token: Token, wanted: string): NameMatch | null {
  const index = SPACELESS_SCRIPT.test(wanted) ? token.folded.indexOf(wanted) : -1
  if (index === -1) return null
  let folded = ''
  let end = token.start
  for (const char of token.text) {
    if (folded.length >= index + wanted.length) break
    folded += fold(char)
    end += char.length
  }
  return { opensSentence: index === 0, end }
}

/** The STT writes the same name as one word or several ("Mikachan", "Mika Chan"), so neighbours are joined. */
function matchRun(found: Token[], at: number, wanted: string): NameMatch | null {
  let run = ''
  for (let i = at; i < found.length && run.length < wanted.length; i++) {
    run += found[i].folded
    if (run === wanted) return { opensSentence: opensAt(found, at), end: found[i].end }
  }
  return null
}

function findName(found: Token[], wanted: string): NameMatch | null {
  for (let at = 0; at < found.length; at++) {
    const inside = matchInsideToken(found[at], wanted)
    if (inside) return { ...inside, opensSentence: inside.opensSentence && opensAt(found, at) }
    const run = matchRun(found, at, wanted)
    if (run) return run
  }
  return null
}

export function decideWake(input: {
  text: string
  word: string
  engagedAt: number | null
  now: number
  windowMs: number
}): WakeDecision {
  const wanted = wantedRun(input.word)
  const found = wanted ? tokens(input.text) : []
  const name = findName(found, wanted)
  if (!name) {
    const engaged = input.engagedAt !== null && input.now - input.engagedAt <= input.windowMs
    return engaged ? { action: 'send', text: input.text } : { action: 'drop' }
  }
  if (!name.opensSentence) return { action: 'send', text: input.text }
  const rest = input.text.slice(name.end).replace(LEADING_PUNCTUATION, '')
  return rest ? { action: 'send', text: rest } : { action: 'wake' }
}
