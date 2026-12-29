import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearPersonCatalogRecallTarget,
  PERSON_CATALOG_RECALL_KEY,
  readPersonCatalogRecallTarget,
  writePersonCatalogRecallTarget,
} from '../person-catalog-recall'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('person catalog recall handoff', () => {
  it('writes a target that the plugin view reads and consumes once', () => {
    const storage = memoryStorage()
    writePersonCatalogRecallTarget({ personId: 'p1', query: 'Bruno', nonce: 7 }, storage)
    expect(storage.getItem(PERSON_CATALOG_RECALL_KEY)).toContain('"nonce":7')
    expect(readPersonCatalogRecallTarget(storage)).toEqual({ personId: 'p1', query: 'Bruno' })
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
  })

  it('fills the nonce when absent and accepts different valid shapes', () => {
    const storage = memoryStorage()
    writePersonCatalogRecallTarget({ personId: 'p2' }, storage)
    expect(readPersonCatalogRecallTarget(storage)).toEqual({ personId: 'p2', query: undefined })

    writePersonCatalogRecallTarget({ query: 'Ana' }, storage)
    expect(readPersonCatalogRecallTarget(storage)).toEqual({ personId: undefined, query: 'Ana' })
  })

  it('drops malformed or empty payloads', () => {
    const storage = memoryStorage()
    for (const raw of ['{not json', '42', 'null', '{"personId":5,"query":"  "}', '{"personId":"  "}']) {
      storage.setItem(PERSON_CATALOG_RECALL_KEY, raw)
      expect(readPersonCatalogRecallTarget(storage), raw).toBeNull()
    }
    writePersonCatalogRecallTarget({ query: '   ' }, storage)
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
  })

  it('clears a pending target and tolerates unavailable or failing storage', () => {
    const storage = memoryStorage()
    writePersonCatalogRecallTarget({ query: 'Bruno' }, storage)
    clearPersonCatalogRecallTarget(storage)
    expect(storage.getItem(PERSON_CATALOG_RECALL_KEY)).toBeNull()

    expect(() => clearPersonCatalogRecallTarget(null)).not.toThrow()
    expect(() => writePersonCatalogRecallTarget({ query: 'Bruno' }, null)).not.toThrow()
    expect(readPersonCatalogRecallTarget(null)).toBeNull()
  })

  it('survives storage failures without breaking the palette', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }
    expect(() => writePersonCatalogRecallTarget({ query: 'Bruno' }, storage)).not.toThrow()
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
    expect(() => clearPersonCatalogRecallTarget(storage)).not.toThrow()
  })

  it('uses global localStorage when present and stays silent when absent', () => {
    expect(() => writePersonCatalogRecallTarget({ query: 'sem storage' })).not.toThrow()
    expect(readPersonCatalogRecallTarget()).toBeNull()

    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    writePersonCatalogRecallTarget({ personId: 'p3', query: 'Bruno' })
    expect(readPersonCatalogRecallTarget()).toEqual({ personId: 'p3', query: 'Bruno' })
    writePersonCatalogRecallTarget({ query: 'Ana' })
    clearPersonCatalogRecallTarget()
    expect(storage.getItem(PERSON_CATALOG_RECALL_KEY)).toBeNull()
  })
})
