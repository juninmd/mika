/** Lowercase and without accents, so "sao" finds "São" and "JOSE" finds "José". */
export function foldForSearch(value: string): string {
  // Only the Latin/Greek/Cyrillic combining marks: stripping every diacritic would also turn か into が.
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .trim()
}

/** Whether any of `texts` contains `query`, ignoring case, accents and stray spaces. An empty query matches. */
export function matchesSearch(query: string, ...texts: (string | null | undefined)[]): boolean {
  const needle = foldForSearch(query)
  return texts.some((text) => foldForSearch(text ?? '').includes(needle))
}

let accented: Map<string, string> | null = null

/** Base letter → itself plus its accented forms ("a" → "aàáâãäå…"), from the Latin blocks of Unicode. */
function letterForms(): Map<string, string> {
  if (accented) return accented
  accented = new Map()
  for (const [from, to] of [
    [0xc0, 0x24f],
    [0x1e00, 0x1eff],
  ]) {
    for (let code = from; code <= to; code++) {
      const char = String.fromCharCode(code)
      const base = foldForSearch(char)
      if (/^[a-z]$/.test(base)) accented.set(base, (accented.get(base) ?? base) + char)
    }
  }
  return accented
}

/**
 * One capture group matching what `matchesSearch` finds for `query`, for `text.split(pattern)`: the
 * odd parts are the matches. Null when there is nothing to search for.
 */
export function searchPattern(query: string): RegExp | null {
  const needle = foldForSearch(query)
  if (!needle) return null
  const forms = letterForms()
  const source = Array.from(needle, (char) => {
    const all = forms.get(char)
    return all ? `[${all}]` : char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }).join('')
  return new RegExp(`(${source})`, 'gi')
}
