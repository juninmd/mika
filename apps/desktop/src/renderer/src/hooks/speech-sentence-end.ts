/** Words that leave a sentence hanging when they are the last one ("pensando que", "and the"),
 * even if the STT put a full stop after them. pt-BR first, then the other UI languages' commonest. */
const HANGING_WORDS = new Set([
  'que',
  'e',
  'mas',
  'porque',
  'então',
  'entao',
  'de',
  'do',
  'da',
  'pra',
  'para',
  'com',
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'se',
  'em',
  'no',
  'na',
  'ou',
  'tipo',
  'quando',
  'and',
  'but',
  'so',
  'because',
  'the',
  'an',
  'to',
  'of',
  'with',
  'or',
  'if',
  'that',
  'y',
  'pero',
  'el',
  'la',
  'et',
  'mais',
  'le',
  'und',
  'aber',
  'der',
  'die',
  'das',
])

const TERMINAL = /[.!?。！？]$/u
const TRAILING_ELLIPSIS = /(\.\.\.|…)$/u

/** The early transcript says the speaker finished: ends in terminal punctuation, not an ellipsis,
 * and the last word does not leave the clause open. Text-only, so it never adds latency. */
export function looksLikeFinishedSentence(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || TRAILING_ELLIPSIS.test(trimmed) || !TERMINAL.test(trimmed)) return false
  const words = trimmed
    .toLocaleLowerCase()
    .replace(/[.!?。！？,;:"'”’)]+$/u, '')
    .split(/\s+/u)
  return !HANGING_WORDS.has(words[words.length - 1] ?? '')
}
