import { describe, expect, it, vi } from 'vitest'
import { submitMiniGameResult } from '../mini-game-result'

const payload = { game: 'tictactoe' as const, result: 'win' as const }

describe('submitMiniGameResult', () => {
  it('sends the result to the backend under mini-game:result', async () => {
    const rpc = { call: vi.fn().mockResolvedValue(undefined) }
    const onError = vi.fn()

    await submitMiniGameResult(rpc, payload, onError)

    expect(rpc.call).toHaveBeenCalledWith('mini-game:result', payload)
    expect(onError).not.toHaveBeenCalled()
  })

  it('reports a rejected save to onError so the player learns the result was lost', async () => {
    const failure = new Error('backend offline')
    const rpc = { call: vi.fn().mockRejectedValue(failure) }
    const onError = vi.fn()

    await submitMiniGameResult(rpc, payload, onError)

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(failure)
  })
})
