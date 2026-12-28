import { formatLocalDuration } from '@mika/sdk-ui/settings'

/** What the model wrote in a card reaches the components as plain JSON: these read it without trusting it. */
export const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

export function textOf(value: unknown): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

const field = (item: unknown, key: string): unknown =>
  item !== null && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined

export const fieldText = (item: unknown, key: string): string => textOf(field(item, key))

export type ChartPoint = { label: string; value: number }

/** A point without a number is left out: drawn as zero it would be a false reading. */
export function chartPoints(value: unknown): ChartPoint[] {
  return listOf(value).flatMap((item) => {
    const number = field(item, 'value')
    return typeof number === 'number' && Number.isFinite(number)
      ? [{ label: fieldText(item, 'label'), value: number }]
      : []
  })
}

/** A day written as `2026-12-24` reads as people of the language write it; any other label is left alone. */
export const dayLabel = (label: string, locale: string) =>
  isoDayLabel(label, locale, { day: '2-digit', month: '2-digit' })

/** The same day by its name, `qui.`: in a week that is how people look for it. */
export const weekdayLabel = (label: string, locale: string) => isoDayLabel(label, locale, { weekday: 'short' })

function isoDayLabel(label: string, locale: string, format: Intl.DateTimeFormatOptions): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(label)) return label
  // The day itself, not an instant: read as UTC and written as UTC, or it would change with the time zone.
  const day = new Date(`${label}T00:00:00Z`)
  if (Number.isNaN(day.getTime())) return label
  return day.toLocaleDateString(locale, { ...format, timeZone: 'UTC' })
}

/** Where a value sits in its range, 0 to 100. */
export function percentOf(value: number, min: number, max: number): number {
  return max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0
}

/** Decimals a set of values needs to be told apart: 0.0347 and 0.0351 with two of them are the same line. */
export function chartDecimals(points: ChartPoint[]): number {
  const largest = Math.max(...points.map(({ value }) => Math.abs(value)))
  return largest > 0 && largest < 1 ? Math.min(15, Math.ceil(-Math.log10(largest)) + 2) : 2
}

export type BarShape = { left: number; width: number }

/** Bars grow from zero, to the left when negative, so their lengths can be compared. */
export function barShapes(points: ChartPoint[]): BarShape[] {
  const min = Math.min(0, ...points.map((point) => point.value))
  const max = Math.max(0, ...points.map((point) => point.value))
  const zero = percentOf(0, min, max)
  return points.map(({ value }) => {
    const end = percentOf(value, min, max)
    return { left: Math.min(zero, end), width: Math.abs(end - zero) }
  })
}

const DAY = 86_400
const two = (value: number) => String(value).padStart(2, '0')

/** A clock while it is a matter of hours; days and hours before that. */
export function countdownText(seconds: number, locale: string): string {
  if (seconds >= DAY) return formatLocalDuration(seconds, locale)
  const hours = Math.floor(seconds / 3600)
  const clock = `${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
  return hours > 0 ? `${hours}:${clock}` : clock
}
