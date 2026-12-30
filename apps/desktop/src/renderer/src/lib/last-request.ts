import type { AppAttachmentPreview, AppMessage } from '../components/app/app-shell.types'
import { imagePreviewsOf } from './attachment-replay'

/** Mirrors `CARD_MARK` in `modules/tools/untrusted_lock.rs`: what a card button says is not the user's own text. */
const CARD_MARK = '▣'

export type LastRequest = {
  text: string
  /** Images sent with the turn, so retrying an image question keeps its image. */
  previews: AppAttachmentPreview[]
}

/**
 * What to send to get the last turn again: the message that started it and what the user added while she
 * worked. A click on a card is left out unless it started the turn: inside a longer text its mark is lost.
 */
export function lastRequest(messages: readonly AppMessage[]): LastRequest | null {
  const said = messages.filter((message) => message.role === 'user')
  const start = said.findLastIndex((message) => !message.joined)
  if (start < 0) return null
  const turn = said.slice(start)
  const [first, ...added] = turn.map((message) => message.content)
  return {
    text: [first, ...added.filter((text) => !text.startsWith(CARD_MARK))].join('\n'),
    previews: imagePreviewsOf(turn.flatMap((message) => message.attachmentPreviews ?? [])),
  }
}
