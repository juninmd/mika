import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from '../../contracts'
import { loadLocale, translations } from '../index'

// A translated string must interpolate the same variables as en-US. A renamed placeholder
// (e.g. `{regiao}`) is never filled in, so the user sees the raw token in the UI.
const PLACEHOLDER = /(?<!\{)\{(\w+)\}(?!\})/g

const placeholdersOf = (text: string): string[] => [...text.matchAll(PLACEHOLDER)].map((m) => m[1] ?? '')

// Placeholders in `text` that `reference` (en-US) does not declare.
const unknownPlaceholders = (reference: string, text: string): string[] => {
  const allowed = new Set(placeholdersOf(reference))
  return placeholdersOf(text).filter((name) => !allowed.has(name))
}

const mismatches = (locale: string, source: Record<string, string | undefined>): string[] =>
  Object.entries(translations[locale] ?? {}).flatMap(([key, text]) => {
    const reference = source[key]
    if (typeof text !== 'string' || typeof reference !== 'string') return []
    return unknownPlaceholders(reference, text).map((name) => `${key}: {${name}}`)
  })

describe('translated strings use the en-US placeholder names', () => {
  for (const locale of SUPPORTED_LOCALES) {
    it(`${locale}: every {placeholder} exists in en-US for the same key`, async () => {
      await loadLocale(locale)
      expect(mismatches(locale, translations['en-US'] ?? {})).toEqual([])
    })
  }
})
