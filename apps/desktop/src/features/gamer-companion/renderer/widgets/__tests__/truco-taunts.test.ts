import { describe, expect, it } from 'vitest'
import { readTrucoTaunts } from '../truco-types'

describe('readTrucoTaunts', () => {
  it('takes the line pools the backend generated for the match', () => {
    const data = {
      taunts: {
        trucoShouts: [],
        taunts: ['Vai com medo?', ''],
        winTaunts: ['Essa foi minha!'],
        loseTaunts: [42, 'Sorte de principiante.'],
        foldLines: [],
        acceptLines: [],
        raiseLines: [],
      },
    }
    const taunts = readTrucoTaunts(data)
    expect(taunts?.taunts).toEqual(['Vai com medo?'])
    expect(taunts?.winTaunts).toEqual(['Essa foi minha!'])
    expect(taunts?.loseTaunts).toEqual(['Sorte de principiante.'])
  })

  it('keeps the table honest (unavailable) when the model produced nothing usable', () => {
    expect(readTrucoTaunts({ taunts: null })).toBeNull()
    expect(readTrucoTaunts(undefined)).toBeNull()
    expect(readTrucoTaunts({ taunts: { taunts: [], winTaunts: [' '], loseTaunts: [] } })).toBeNull()
  })
})
