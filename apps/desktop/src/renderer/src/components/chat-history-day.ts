import type { ChatHistoryMessage } from './chat-history-utils'

const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0)

/**
 * Heading of the day `current` opens in the list ("today", "yesterday", "Monday, December 21"), or
 * null when it is on the same day as the message above it. The bubbles only show the time, so without
 * it a talk from last week read as if it were from today.
 */
export function dayHeading(
  current: ChatHistoryMessage,
  previous: ChatHistoryMessage | undefined,
  locale: string,
  now = Date.now(),
): string | null {
  const day = dayStart(current.timestamp)
  if (previous && dayStart(previous.timestamp) === day) return null
  const daysAgo = Math.round((dayStart(now) - day) / 86_400_000)
  if (daysAgo === 0 || daysAgo === 1) {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-daysAgo, 'day')
  }
  const sameYear = new Date(day).getFullYear() === new Date(now).getFullYear()
  const year = sameYear ? undefined : 'numeric'
  return new Date(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year })
}
