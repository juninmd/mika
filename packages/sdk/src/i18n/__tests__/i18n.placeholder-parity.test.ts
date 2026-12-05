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

type Dictionary = Record<string, string | undefined>
const dictionaryOf = (locale: string): Dictionary =>
  (translations as Record<string, Dictionary | undefined>)[locale] ?? {}

const mismatches = (locale: string, source: Dictionary): string[] =>
  Object.entries(dictionaryOf(locale)).flatMap(([key, text]) => {
    const reference = source[key]
    if (typeof text !== 'string' || typeof reference !== 'string') return []
    return unknownPlaceholders(reference, text).map((name) => `${key}: {${name}}`)
  })

describe('translated strings use the en-US placeholder names', () => {
  for (const locale of SUPPORTED_LOCALES) {
    it(`${locale}: every {placeholder} exists in en-US for the same key`, async () => {
      await loadLocale(locale)
      expect(mismatches(locale, dictionaryOf('en-US'))).toEqual([])
    })
  }
})
