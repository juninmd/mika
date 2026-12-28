import { describe, expect, it } from 'vitest'
import type { AppMessage } from '../../components/app/app-shell.types'
import { lastRequest } from '../last-request'

const said = (content: string): AppMessage => ({ id: content, role: 'user', content, timestamp: 0 })
const joined = (content: string): AppMessage => ({ ...said(content), joined: true })

// Retrying used to send only the newest user line: after a correction, that is half of the request.
describe('lastRequest', () => {
  it('is the whole request of the last turn, corrections included, and nothing of a failed one before it', () => {
    const turn = [said('organiza a viagem'), joined('▣ [Cartão] Paraty'), joined('só o sábado')]
    expect(lastRequest([said('oi'), ...turn])).toBe('organiza a viagem\nsó o sábado')
  })

  it('is the click itself when a card started the turn, and nothing without a request', () => {
    expect(lastRequest([said('▣ [Cartão] Responder Ana')])).toBe('▣ [Cartão] Responder Ana')
    expect(lastRequest([])).toBeNull()
  })
})
