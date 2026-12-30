import { describe, expect, it } from 'vitest'
import type { AppMessage } from '../../components/app/app-shell.types'
import { lastRequest } from '../last-request'

const PREVIEW = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }
const said = (content: string): AppMessage => ({ id: content, role: 'user', content, timestamp: 0 })
const joined = (content: string): AppMessage => ({ ...said(content), joined: true })

// Retrying used to send only the newest user line: after a correction, that is half of the request.
describe('lastRequest', () => {
  it('is the whole request of the last turn, corrections included, and nothing of a failed one before it', () => {
    const turn = [said('organiza a viagem'), joined('▣ [Cartão] Paraty'), joined('só o sábado')]
    expect(lastRequest([said('oi'), ...turn])).toEqual({
      text: 'organiza a viagem\nsó o sábado',
      previews: [],
    })
  })

  it('is the click itself when a card started the turn, and nothing without a request', () => {
    expect(lastRequest([said('▣ [Cartão] Responder Ana')])).toEqual({
      text: '▣ [Cartão] Responder Ana',
      previews: [],
    })
    expect(lastRequest([])).toBeNull()
  })

  it('keeps the image of an image turn, leaving out PDF chips and earlier turns', () => {
    const imageTurn: AppMessage = {
      ...said('Que cor tem esta imagem?'),
      attachmentPreviews: [PREVIEW, { pdf: 'ata.pdf' }],
    }
    const older = { ...said('turno anterior'), attachmentPreviews: [PREVIEW] }
    expect(lastRequest([older, imageTurn, joined('e o formato?')])).toEqual({
      text: 'Que cor tem esta imagem?\ne o formato?',
      previews: [PREVIEW],
    })
  })
})
