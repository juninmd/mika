import { describe, expect, it } from 'vitest'
import { DESKTOP_RUNTIME_INVOKE_ROUTES } from '../desktop-ipc'

describe('desktopSettingsSetResponseSchema preserva accepted/rejectedReason', () => {
  const responseSchema = DESKTOP_RUNTIME_INVOKE_ROUTES.settingsSet.responseSchema

  it('mantém accepted:false e rejectedReason numa recusa de escrita', () => {
    const raw = {
      success: false,
      change: {
        path: 'llm.apiKey',
        value: 'x',
        source: 'renderer',
        timestamp: 1,
        accepted: false,
        rejectedReason: 'schema inválido para a raiz "llm"',
      },
      error: 'schema inválido para a raiz "llm"',
    }

    const parsed = responseSchema.parse(raw)

    expect(parsed.change).toMatchObject({ accepted: false, rejectedReason: 'schema inválido para a raiz "llm"' })
  })

  it('mantém accepted:true numa escrita aceita', () => {
    const raw = {
      success: true,
      change: {
        path: 'voice.ttsProvider',
        value: 'supertonic',
        source: 'renderer',
        timestamp: 1,
        accepted: true,
      },
    }

    const parsed = responseSchema.parse(raw)

    expect(parsed.change).toMatchObject({ accepted: true })
  })
})

describe('chat sessions aceitam títulos de até 80 caracteres e recusam vazio/excesso', () => {
  const schema = DESKTOP_RUNTIME_INVOKE_ROUTES.chatSessionRename.requestSchema

  it('apara espaços e conta caracteres Unicode, não bytes', () => {
    expect(schema.parse({ sessionId: 's1', title: '  Guia Elden Ring  ' }).title).toBe('Guia Elden Ring')
    expect(schema.parse({ sessionId: 's1', title: '🔥'.repeat(80) }).title).toHaveLength(160)
    expect(() => schema.parse({ sessionId: 's1', title: '   ' })).toThrow()
    expect(() => schema.parse({ sessionId: 's1', title: 'a'.repeat(81) })).toThrow()
  })
})

describe('chatSend aceita só imagens e PDFs dentro do teto de anexos', () => {
  const schema = DESKTOP_RUNTIME_INVOKE_ROUTES.chatSend.requestSchema
  const image = { type: 'image', mimeType: 'image/png', data: 'QUJD' }

  it('aceita de zero a quatro imagens e mensagem vazia com anexo', () => {
    expect(schema.parse({ message: '', attachments: [] }).attachments).toEqual([])
    expect(schema.parse({ message: '', attachments: [image, image, image, image] }).attachments).toHaveLength(4)
  })

  it('recusa MIME fora da lista, base64 vazio e mais de quatro anexos', () => {
    expect(() => schema.parse({ message: 'oi', attachments: [{ ...image, mimeType: 'image/svg+xml' }] })).toThrow()
    expect(() => schema.parse({ message: 'oi', attachments: [{ ...image, data: '' }] })).toThrow()
    expect(() => schema.parse({ message: 'oi', attachments: [image, image, image, image, image] })).toThrow()
  })

  it('aceita PDF por caminho ou por conteúdo, nunca pelos dois nem sem nenhum', () => {
    const pdf = { type: 'pdf', name: 'ata.pdf' }
    const send = (extra: object) => schema.parse({ message: '', attachments: [image, { ...pdf, ...extra }] })
    expect(send({ path: '/tmp/ata.pdf' }).attachments?.[1]).toEqual({ ...pdf, path: '/tmp/ata.pdf' })
    expect(send({ data: 'QUJD' }).attachments?.[1]).toEqual({ ...pdf, data: 'QUJD' })
    expect(() => send({})).toThrow()
    expect(() => send({ path: '/tmp/ata.pdf', data: 'QUJD' })).toThrow()
  })
})
