import { expect, it } from 'vitest'
import { toHistoryMessages } from '../chat-history-panel-utils'
import { mergeHistoryMessages } from '../chat-history-utils'

it('shows a stored assistant reply once and keeps tags that the user typed', () => {
  const user = { id: '1', role: 'user', content: 'O que significa <|SHRUG|>?', timestamp: 1 } as const
  const liveReply = { id: 'event-2', role: 'assistant', content: 'É uma animação.', timestamp: 2 } as const
  const storedReply = { ...liveReply, id: '2', content: '<|SHRUG|>\nÉ uma animação.' }

  const history = mergeHistoryMessages(toHistoryMessages([user, storedReply]), [liveReply])

  expect(history).toEqual([user, { ...liveReply, id: '2' }])
})
