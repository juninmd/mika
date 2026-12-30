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

describe('chatSearchSessions valida o limite de conversas e exige sessionId/sessionTitle na resposta', () => {
  const route = DESKTOP_RUNTIME_INVOKE_ROUTES.chatSearchSessions

  it('aceita limite opcional de 1 a 50 e recusa fora disso', () => {
    expect(route.requestSchema.parse({})).toEqual({})
    expect(route.requestSchema.parse({ limit: 50 })).toEqual({ limit: 50 })
    expect(() => route.requestSchema.parse({ limit: 0 })).toThrow()
    expect(() => route.requestSchema.parse({ limit: 51 })).toThrow()
    expect(() => route.requestSchema.parse({ limit: 1.5 })).toThrow()
  })

  it('preserva o id e o título da conversa em cada mensagem', () => {
    const parsed = route.responseSchema.parse({
      messages: [{ id: 'm1', role: 'user', content: 'oi', timestamp: 1, sessionId: 's1', sessionTitle: 'Malenia' }],
    })
    expect(parsed.messages[0]).toMatchObject({ sessionId: 's1', sessionTitle: 'Malenia' })
    expect(() =>
      route.responseSchema.parse({ messages: [{ id: 'm1', role: 'user', content: 'oi', timestamp: 1 }] }),
    ).toThrow()
  })
})

describe('chatTruncateFrom aceita só um messageId válido e devolve quantas linhas saíram', () => {
  const route = DESKTOP_RUNTIME_INVOKE_ROUTES.chatTruncateFrom

  it('exige messageId 1..128 sem caracteres de controle e apara espaços', () => {
    expect(route.requestSchema.parse({ messageId: '  m1  ' })).toEqual({ messageId: 'm1' })
    expect(() => route.requestSchema.parse({})).toThrow()
    expect(() => route.requestSchema.parse({ messageId: '   ' })).toThrow()
    expect(() => route.requestSchema.parse({ messageId: 'a'.repeat(129) })).toThrow()
    expect(() => route.requestSchema.parse({ messageId: 'm1\u0000x' })).toThrow()
  })

  it('exige success e removed inteiro não negativo na resposta', () => {
    expect(route.responseSchema.parse({ success: true, removed: 3 })).toEqual({ success: true, removed: 3 })
    expect(() => route.responseSchema.parse({ success: true })).toThrow()
    expect(() => route.responseSchema.parse({ success: true, removed: -1 })).toThrow()
    expect(() => route.responseSchema.parse({ success: true, removed: 1.5 })).toThrow()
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

describe('chat attachments thumbnails cross IPC only bounded and well-formed', () => {
  const schema = DESKTOP_RUNTIME_INVOKE_ROUTES.chatSend.requestSchema
  const preview = { mimeType: 'image/png', preview: 'data:image/jpeg;base64,UHJldmlldw==' }

  it('accepts bounded previews on send and history with closed MIME and strict base64', () => {
    expect(schema.parse({ message: 'que cor?', attachmentPreviews: [preview] }).attachmentPreviews).toEqual([preview])
    expect(
      DESKTOP_RUNTIME_INVOKE_ROUTES.chatHistory.responseSchema.parse({
        messages: [{ id: 'm1', role: 'user', content: 'que cor?', timestamp: 1, attachmentPreviews: [preview] }],
      }).messages[0].attachmentPreviews,
    ).toEqual([preview])
  })

  it('rejects malformed, unsupported or oversized previews', () => {
    expect(() =>
      schema.parse({ message: 'oi', attachmentPreviews: [preview, preview, preview, preview, preview] }),
    ).toThrow()
    expect(() =>
      schema.parse({ message: 'oi', attachmentPreviews: [{ ...preview, mimeType: 'image/svg+xml' }] }),
    ).toThrow()
    expect(() =>
      schema.parse({ message: 'oi', attachmentPreviews: [{ ...preview, preview: 'https://example.com/a.png' }] }),
    ).toThrow()
    expect(() =>
      schema.parse({ message: 'oi', attachmentPreviews: [{ ...preview, preview: 'data:image/png;base64,!!!' }] }),
    ).toThrow()
    const tooBig = `data:image/png;base64,${'A'.repeat(200_000)}`
    expect(() => schema.parse({ message: 'oi', attachmentPreviews: [{ ...preview, preview: tooBig }] })).toThrow()
  })
})
