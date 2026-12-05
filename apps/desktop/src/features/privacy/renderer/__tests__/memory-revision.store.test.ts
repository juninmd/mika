import { beforeEach, describe, expect, it } from 'vitest'
import { useMemoryRevisionStore } from '../memory-revision.store'

describe('useMemoryRevisionStore', () => {
  beforeEach(() => {
    useMemoryRevisionStore.setState({ revision: 0 })
  })

  it('incrementa a revisão a cada limpeza, para que a lista de memórias recarregue', () => {
    useMemoryRevisionStore.getState().bump()
    useMemoryRevisionStore.getState().bump()

    expect(useMemoryRevisionStore.getState().revision).toBe(2)
  })
})
