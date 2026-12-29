import { describe, expect, it } from 'vitest'
import {
  PERSON_CATALOG_RECALL_KEY,
  readPersonCatalogRecallTarget,
  writePersonCatalogRecallTarget,
} from '../person-catalog-recall'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

describe('person catalog recall handoff', () => {
  it('writes a target that the plugin view reads and consumes once', () => {
    const storage = memoryStorage()
    writePersonCatalogRecallTarget({ personId: 'p1', query: 'Bruno', nonce: 7 }, storage)
    expect(storage.getItem(PERSON_CATALOG_RECALL_KEY)).toContain('"nonce":7')
    expect(readPersonCatalogRecallTarget(storage)).toEqual({ personId: 'p1', query: 'Bruno' })
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
  })

  it('drops malformed or empty payloads', () => {
    const storage = memoryStorage()
    storage.setItem(PERSON_CATALOG_RECALL_KEY, '{not json')
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
    writePersonCatalogRecallTarget({ query: '   ' }, storage)
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
  })

  it('survives storage failures without breaking the palette', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {},
    }
    expect(() => writePersonCatalogRecallTarget({ query: 'Bruno' }, storage)).not.toThrow()
    expect(readPersonCatalogRecallTarget(storage)).toBeNull()
  })
})
