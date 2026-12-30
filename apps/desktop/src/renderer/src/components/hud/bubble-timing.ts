import { bubbleDwellMs } from '../../hooks/mika-events-helpers'
import type { AppStatus } from '../app/app-shell.types'

/** Floor after a long speech: the text already sat there while she spoke, but a cut to nothing reads as a glitch. */
export const BUBBLE_MIN_TAIL_MS = 2_500

/** A photo is looked at, not read: its line alone would be gone before the photo was seen. */
const PHOTO_MS = 12_000

/** How long a line stays readable, with whatever came with it. */
export const bubbleStayMs = (text: string, hasPhoto: boolean): number =>
  Math.max(BUBBLE_MIN_TAIL_MS, bubbleDwellMs(text) + (hasPhoto ? PHOTO_MS : 0))

const BUSY: ReadonlySet<AppStatus> = new Set(['thinking', 'acting', 'confirming', 'speaking'])

/**
 * When the speech bubble should fade, counted from now — or `null` to keep it.
 *
 * Reading time is proportional to length (`bubbleDwellMs`) and counts from when the text was first
 * shown; while she is still thinking or speaking, or while the pointer rests on the bubble or
 * the user pinned it, it never fades.
 */
export function bubbleHideDelayMs(input: {
  status: AppStatus
  text: string
  shownForMs: number
  hovered: boolean
  pinned: boolean
  hasPhoto?: boolean
}): number | null {
  if (input.hovered || input.pinned || BUSY.has(input.status)) return null
  return Math.max(BUBBLE_MIN_TAIL_MS, bubbleStayMs(input.text, input.hasPhoto ?? false) - Math.max(0, input.shownForMs))
}
