export const MAX_SUGGESTION_CHARS = 120
export const NONE_TOKEN = '[NONE]'

/** Validates the IPC boundary payload before an untrusted model suggestion becomes a clickable chip. */
export function usableSuggestion(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .trim()
    .replace(/^["“”]+/, '')
    .replace(/["“”]+$/, '')
    .trim()
  if (!text || text.includes(NONE_TOKEN) || /[\r\n]/.test(text) || [...text].length > MAX_SUGGESTION_CHARS) return null
  return text
}

export function chipShouldShow(suggestion: string | null, draft: string, isSending: boolean): suggestion is string {
  return Boolean(suggestion) && draft === '' && !isSending
}
