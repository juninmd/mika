import type { AppMessage } from '../components/app/app-shell.types'

/** Mirrors `CARD_MARK` in `modules/tools/untrusted_lock.rs`: what a card button says is not the user's own text. */
const CARD_MARK = '▣'

/**
 * What to send to get the last turn again: the message that started it and what the user added while she
 * worked. A click on a card is left out unless it started the turn: inside a longer text its mark is lost.
 */
export function lastRequest(messages: readonly AppMessage[]): string | null {
  const said = messages.filter((message) => message.role === 'user')
  const start = said.findLastIndex((message) => !message.joined)
  if (start < 0) return null
  const [first, ...added] = said.slice(start).map((message) => message.content)
  return [first, ...added.filter((text) => !text.startsWith(CARD_MARK))].join('\n')
}
