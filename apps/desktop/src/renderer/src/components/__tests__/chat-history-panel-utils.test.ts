import { expect, it } from 'vitest'
import { historyToMarkdown, toCrossSessionMessages, toHistoryMessages } from '../chat-history-panel-utils'
import { mergeHistoryMessages } from '../chat-history-utils'

it('shows a stored assistant reply once and keeps tags that the user typed', () => {
  const user = { id: '1', role: 'user', content: 'O que significa <|SHRUG|>?', timestamp: 1 } as const
  const liveReply = { id: 'event-2', role: 'assistant', content: 'É uma animação.', timestamp: 2 } as const
  const storedReply = { ...liveReply, id: '2', content: '<|SHRUG|>\nÉ uma animação.' }

  const history = mergeHistoryMessages(toHistoryMessages([user, storedReply]), [liveReply])

  expect(history).toEqual([user, { ...liveReply, id: '2' }])
})

it('shows what Mika did under the reply it produced, never as a bubble of its own', () => {
  const tool = (name: string, summary: string, ok = true) =>
    ({
      id: `t-${name}`,
      role: 'tool',
      content: JSON.stringify({ name, ok, summary, durationMs: 40 }),
      timestamp: 2,
    }) as const
  const history = toHistoryMessages([
    { id: '1', role: 'user', content: 'Me lembra sábado às 14h', timestamp: 1 },
    tool('reminder', 'sáb 14:00'),
    tool('memory_console', 'falhou', false),
    { id: '2', role: 'assistant', content: 'Anotado!', timestamp: 3 },
    { id: '3', role: 'user', content: 'Valeu', timestamp: 4 },
    { id: '4', role: 'assistant', content: 'De nada', timestamp: 5 },
  ])

  expect(history.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  expect(history[1].tools).toEqual([
    { id: 't-reminder', name: 'reminder', ok: true, summary: 'sáb 14:00', durationMs: 40 },
    { id: 't-memory_console', name: 'memory_console', ok: false, summary: 'falhou', durationMs: 40 },
  ])
  expect(history[3].tools).toBeUndefined()
})

it('shows a photo with the reply it came with, and never under what the user says next', () => {
  const photo = 'mika-selfie:selfie-0123456789abcdef0123456789abcdef.jpg'
  const sent = JSON.stringify({ name: 'selfie', ok: true, summary: '', photo })
  const history = toHistoryMessages([
    { id: '1', role: 'tool', content: sent, timestamp: 1 },
    { id: '2', role: 'assistant', content: 'Olha eu aqui', timestamp: 2 },
    { id: '3', role: 'tool', content: sent, timestamp: 3 },
    { id: '4', role: 'user', content: 'Linda', timestamp: 4 },
    { id: '5', role: 'assistant', content: 'Valeu', timestamp: 5 },
  ])
  expect(history.map((message) => message.photos)).toEqual([[photo], undefined, undefined])
})

it('drops a tool row whose stored content is not a trace instead of breaking the panel', () => {
  const history = toHistoryMessages([
    { id: 't', role: 'tool', content: 'não é json', timestamp: 1 },
    { id: 'a', role: 'assistant', content: 'Oi', timestamp: 2 },
  ])
  expect(history).toEqual([{ id: 'a', role: 'assistant', content: 'Oi', timestamp: 2 }])
})

it('does not carry tools of a failed turn over to the next reply', () => {
  const history = toHistoryMessages([
    { id: 't', role: 'tool', content: JSON.stringify({ name: 'steam', ok: true, summary: 'x' }), timestamp: 1 },
    { id: 's', role: 'system', content: 'Erro do provedor', timestamp: 2 },
    { id: 'a', role: 'assistant', content: 'Oi', timestamp: 3 },
  ])
  expect(history[1].tools).toBeUndefined()
})

it('shows the action that went on after the user stopped the reply, marked as not interrupted', () => {
  const erase = { name: 'memory_console', ok: false, stillRunning: true, summary: '' }
  const history = toHistoryMessages([
    { id: 'u', role: 'user-unanswered', content: 'Apaga tudo', timestamp: 1 },
    { id: 't', role: 'tool', content: JSON.stringify(erase), timestamp: 2 },
    { id: 's', role: 'system', content: 'Resposta interrompida.', timestamp: 3 },
    { id: 'a', role: 'assistant', content: 'Oi', timestamp: 4 },
  ])
  expect(history[0]).toMatchObject({ role: 'user', content: 'Apaga tudo' })
  expect(history[1].tools).toEqual([{ id: 't', ...erase }])
  expect(history[2].tools).toBeUndefined()
})

it('exports each note under who said it, with the text as text and not as a heading', () => {
  const labels: Record<string, string> = {
    'shell.history.title': 'Memória da',
    'shell.history.roleUser': 'Você',
    'shell.history.roleMika': 'Mika',
    'shell.history.roleSystem': 'Sistema',
  }
  const t = ((key: string) => labels[key] ?? key) as unknown as Parameters<typeof historyToMarkdown>[1]
  const markdown = historyToMarkdown(
    [
      { id: '1', role: 'user', content: 'Oi', timestamp: 0 },
      { id: '2', role: 'system', content: 'A resposta falhou', timestamp: 0 },
      { id: '3', role: 'assistant', content: 'Voltei', timestamp: 0 },
    ],
    t,
    'pt-BR',
  )

  const authors = [...markdown.matchAll(/^### \*\*(.+)\*\*/gm)].map((heading) => heading[1])
  expect(authors).toEqual(['Você', 'Sistema', 'Mika'])
  // `text` followed by `---` on the next line is a level 2 heading in Markdown.
  expect(markdown).not.toMatch(/\S\n---/)
})

it('carries the stored image previews through to the history bubbles', () => {
  const preview = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }
  const history = toHistoryMessages([
    { id: 'u', role: 'user', content: 'que cor?', timestamp: 1, attachmentPreviews: [preview] },
  ])
  expect(history[0]?.attachmentPreviews).toEqual([preview])
})

it('dedupes cross-session hits and keeps the conversation badge fields on each bubble', () => {
  const row = {
    id: 'x1',
    role: 'user',
    content: 'A Malenia é a chefe mais difícil',
    timestamp: 10,
    sessionId: 'guide',
    sessionTitle: 'Malenia',
  }
  const history = toCrossSessionMessages([
    row,
    { ...row },
    { ...row, id: 't1', role: 'tool', content: '{}' },
    { ...row, id: 'x2', role: 'user-unanswered', content: 'outra tentativa' },
  ])
  expect(history.map((message) => message.id)).toEqual(['x1', 'x2'])
  expect(history[0]).toMatchObject({
    sessionId: 'guide',
    sessionTitle: 'Malenia',
    role: 'user',
  })
  expect(history[1]).toMatchObject({
    sessionId: 'guide',
    sessionTitle: 'Malenia',
    role: 'user',
    content: 'outra tentativa',
  })
})
