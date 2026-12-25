import { describe, expect, it } from 'vitest'
import { matchesSearch, searchPattern } from '../fold-search'

describe('matchesSearch', () => {
  it('ignores accents, case and stray spaces on both sides', () => {
    expect(matchesSearch(' sao ', 'Mora em São Paulo')).toBe(true)
    expect(matchesSearch('CAFÉ', 'gosta de cafe')).toBe(true)
    expect(matchesSearch('voz', undefined, 'Fala e VOZ')).toBe(true)
    expect(matchesSearch('rio', 'São Paulo', null)).toBe(false)
  })

  it('keeps Japanese voiced sounds apart', () => {
    expect(matchesSearch('か', 'が')).toBe(false)
  })
})

describe('searchPattern', () => {
  it('splits out exactly what the search found, accents and all', () => {
    expect('Ação e reação'.split(searchPattern('acao') as RegExp)).toEqual(['', 'Ação', ' e re', 'ação', ''])
  })

  it('treats symbols as plain text and an empty query as nothing', () => {
    expect('C++ (2)'.split(searchPattern('c++ (') as RegExp)).toEqual(['', 'C++ (', '2)'])
    expect(searchPattern('  ')).toBeNull()
  })
})
