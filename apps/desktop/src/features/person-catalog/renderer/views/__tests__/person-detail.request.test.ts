import { describe, expect, it } from 'vitest'
import { requestPersonDetail } from '../person-detail.request'
import type { FullPerson } from '../person-detail-parts'

type Pending = { identifier: string; resolve: (value: unknown) => void }

function controlledRpc() {
  const pending: Pending[] = []
  const rpc = {
    call: (_method: string, args: Record<string, unknown>) =>
      new Promise((resolve) => {
        pending.push({ identifier: String(args.identifier), resolve })
      }),
  }
  const respond = (identifier: string, name: string) => {
    const entry = pending.find((p) => p.identifier === identifier)
    entry?.resolve({ success: true, data: { id: identifier, primaryName: name } as unknown as FullPerson })
  }
  return { rpc, respond }
}

describe('person detail request — selection race', () => {
  it('drops a late response for a person that is no longer selected', async () => {
    const { rpc, respond } = controlledRpc()
    let selected = 'pc_a'
    const isCurrentA = () => selected === 'pc_a'
    const isCurrentB = () => selected === 'pc_b'

    const requestA = requestPersonDetail(rpc, 'pc_a', isCurrentA)
    selected = 'pc_b'
    const requestB = requestPersonDetail(rpc, 'pc_b', isCurrentB)

    respond('pc_b', 'Selected')
    respond('pc_a', 'Previous')

    expect(await requestB).toMatchObject({ id: 'pc_b', primaryName: 'Selected' })
    expect(await requestA).toBeNull()
  })

  it('returns null when the response is not successful', async () => {
    const rpc = { call: async () => ({ success: false }) }
    expect(await requestPersonDetail(rpc, 'pc_x', () => true)).toBeNull()
  })
})
