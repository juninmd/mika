import { describe, expect, it } from 'vitest'
import { historyRowSpacing } from '../chat-history-spacing'
import type { ChatHistoryMessage } from '../chat-history-utils'

const msg = (id: string, role: ChatHistoryMessage['role']): ChatHistoryMessage => ({
  id,
  role,
  content: id,
  timestamp: 1,
})

describe('historyRowSpacing', () => {
  it('leaves the first row without top padding', () => {
    expect(historyRowSpacing(undefined, msg('u1', 'user'))).toBe('')
  })

  it('tightens consecutive messages from the same sender', () => {
    expect(historyRowSpacing(msg('u1', 'user'), msg('u2', 'user'))).toBe('pt-2')
    expect(historyRowSpacing(msg('a1', 'assistant'), msg('a2', 'assistant'))).toBe('pt-2')
  })

  it('gives distinct speakers a generous gap', () => {
    expect(historyRowSpacing(msg('u1', 'user'), msg('a1', 'assistant'))).toBe('pt-4')
    expect(historyRowSpacing(msg('a1', 'assistant'), msg('u2', 'user'))).toBe('pt-4')
  })
})
