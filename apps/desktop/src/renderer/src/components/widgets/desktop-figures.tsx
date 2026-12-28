import { useI18n } from '../../hooks/useI18n'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { chartPoints, fieldText, listOf, percentOf, textOf } from './widget-data'
import { monthGrid, parts } from './widget-shapes'

/** One hue, strong to faint: the legend beside it is in the same order and has the numbers. */
const SHADES = ['opacity-100', 'opacity-75', 'opacity-55', 'opacity-40', 'opacity-25']
const GAP = 1

type DonutProps = { points?: unknown; label?: string; unit?: string; weight?: number }

const Donut = widgetComponent(
  desktopApi('Donut', { points: PROP.list }, { label: PROP.text, unit: PROP.text }),
  ({ props }: { props: DonutProps }) => {
    const { t, locale } = useI18n()
    const slices = parts(chartPoints(props.points), t('widgets.donut.others'))
    const unit = textOf(props.unit)
    return (
      <figure style={weightStyle(props.weight)} className="min-w-0">
        {props.label && <figcaption className="mb-2 text-caption text-text-muted">{props.label}</figcaption>}
        <div className="flex min-w-0 items-center gap-4">
          <svg viewBox="0 0 36 36" aria-hidden="true" className="size-24 shrink-0 -rotate-90 text-accent">
            {slices.map(({ start, percent }, index) => (
              <circle
                key={SHADES[index]}
                cx={18}
                cy={18}
                r={14}
                pathLength={100}
                strokeWidth={6}
                strokeDasharray={`${slices.length > 1 ? Math.max(0.5, percent - GAP) : 100} 100`}
                strokeDashoffset={-start}
                className={`fill-none stroke-current ${SHADES[index]}`}
              />
            ))}
          </svg>
          <ul className="min-w-0 flex-1 space-y-1">
            {slices.map(({ label, value, percent }, index) => (
              <li key={SHADES[index]} className="flex min-w-0 items-baseline gap-2 text-caption">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-sm bg-accent ${SHADES[index]}`} />
                <span className="min-w-0 flex-1 break-words text-text-main">
                  {label}
                  <span className="block tabular-nums text-text-muted">
                    {value.toLocaleString(locale)}
                    {unit && ` ${unit}`}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-text-main">
                  {(percent / 100).toLocaleString(locale, { style: 'percent' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </figure>
    )
  },
)

const GAUGE_INK: Record<string, string> = { ok: 'text-ok', warn: 'text-warn', danger: 'text-danger' }

type GaugeProps = {
  label?: string
  value?: number
  min?: number
  max?: number
  unit?: string
  tone?: string
  weight?: number
}

const gaugeUnit = (unit: string) => (unit === '%' || unit === '' ? unit : ` ${unit}`)

/** How far a reading is in its range: a temperature, a battery, the use of the processor. */
const Gauge = widgetComponent(
  desktopApi(
    'Gauge',
    { label: PROP.text, value: PROP.number },
    { min: PROP.number, max: PROP.number, unit: PROP.text, tone: PROP.text },
  ),
  ({ props }: { props: GaugeProps }) => {
    const { locale } = useI18n()
    const { value = 0, min = 0, max = 100 } = props
    const read = `${value.toLocaleString(locale)}${gaugeUnit(textOf(props.unit))}`
    const arc = 'M4 20 A16 16 0 0 1 36 20'
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 text-center">
        <meter className="sr-only" aria-label={props.label} value={value} min={min} max={max}>
          {read}
        </meter>
        <svg viewBox="0 0 40 23" aria-hidden="true" className="mx-auto w-full max-w-36">
          <path d={arc} strokeWidth={5} strokeLinecap="round" className="fill-none stroke-surface-raise-strong" />
          {percentOf(value, min, max) > 0 && (
            <path
              d={arc}
              pathLength={100}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={`${percentOf(value, min, max)} 200`}
              className={`fill-none stroke-current ${GAUGE_INK[props.tone ?? ''] ?? 'text-accent'}`}
            />
          )}
        </svg>
        <p className="-mt-5 text-lg font-semibold tabular-nums text-text-main">{read}</p>
        <p className="break-words text-caption text-text-muted">{props.label}</p>
      </div>
    )
  },
)

type HeatmapProps = { columns?: unknown; rows?: unknown; label?: string; weight?: number }

/** Where the big numbers are in a table. The number is written: the shade only leads the eye. */
const Heatmap = widgetComponent(
  desktopApi('Heatmap', { columns: PROP.list, rows: PROP.list }, { label: PROP.text }),
  ({ props }: { props: HeatmapProps }) => {
    const { locale } = useI18n()
    const rows = listOf(props.rows).map((row) => ({
      label: fieldText(row, 'label'),
      values: listOf((row as { values?: unknown } | null)?.values).map((value) =>
        typeof value === 'number' ? value : null,
      ),
    }))
    const known = rows.flatMap(({ values }) => values).filter((value) => value !== null)
    const [min, max] = [Math.min(0, ...known), Math.max(...known)]
    return (
      <table
        style={weightStyle(props.weight)}
        className="w-full min-w-0 table-fixed border-separate border-spacing-0.5 text-caption"
      >
        {props.label && <caption className="pb-1 text-left text-text-muted">{props.label}</caption>}
        <thead>
          <tr>
            <td className="w-12" />
            {listOf(props.columns).map((column, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a column is its position
              <th key={index} scope="col" className="truncate font-normal text-text-muted">
                {textOf(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, values }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a row is its position
            <tr key={index}>
              <th scope="row" className="truncate pr-1 text-left font-normal text-text-muted">
                {label}
              </th>
              {values.map((value, column) => (
                <td
                  // biome-ignore lint/suspicious/noArrayIndexKey: a cell is its column
                  key={column}
                  className="relative overflow-hidden rounded bg-surface-raise py-1 text-center tabular-nums text-text-main"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 bg-accent"
                    style={{ opacity: (percentOf(value ?? min, min, max) / 100) * 0.55 }}
                  />
                  <span className="relative">{value?.toLocaleString(locale, { maximumFractionDigits: 1 })}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  },
)

/** Sunday where the browser cannot say on which day a week starts. */
function firstDayOf(locale: string): number {
  const region = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }
  return (region.getWeekInfo?.().firstDay ?? 7) % 7
}

type CalendarProps = { month?: string; marks?: unknown; weight?: number }

/** A month with the days that matter, each named under it: a color alone would not say why. */
const Calendar = widgetComponent(
  desktopApi('Calendar', { month: PROP.text }, { marks: PROP.list }),
  ({ props }: { props: CalendarProps }) => {
    const { locale } = useI18n()
    const [year, month] = textOf(props.month).split('-').map(Number)
    if (!(year && month >= 1 && month <= 12)) return null
    const first = firstDayOf(locale)
    const write = (day: number, options: Intl.DateTimeFormatOptions) =>
      new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(locale, { ...options, timeZone: 'UTC' })
    const marks = listOf(props.marks).map((mark) => ({
      day: Number(fieldText(mark, 'day')),
      label: fieldText(mark, 'label'),
    }))
    const now = new Date()
    const isToday = (day: number) => now.getFullYear() === year && now.getMonth() === month - 1 && now.getDate() === day
    const weeks = monthGrid(year, month, first)
    return (
      <div style={weightStyle(props.weight)} className="min-w-0">
        <table className="w-full table-fixed text-center text-caption tabular-nums text-text-main">
          <caption className="pb-1.5 text-left text-[13px] font-medium first-letter:uppercase">
            {write(1, { month: 'long', year: 'numeric' })}
          </caption>
          <thead>
            <tr>
              {weeks[1].map((day) => (
                <th key={day} scope="col" className="pb-1 font-normal text-text-muted">
                  {write(day ?? 1, { weekday: 'narrow' })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a week is its position
              <tr key={index}>
                {week.map((day, weekday) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a weekday is its position
                  <td key={weekday} className="p-0.5">
                    {day && (
                      <span
                        aria-current={isToday(day) ? 'date' : undefined}
                        data-marked={marks.some((mark) => mark.day === day) || undefined}
                        className="mx-auto flex size-7 items-center justify-center rounded-full aria-[current]:ring-1 aria-[current]:ring-border-strong data-marked:bg-accent-soft data-marked:font-semibold data-marked:text-accent-text"
                      >
                        {day}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-2 space-y-1 text-caption">
          {marks.map(({ day, label }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two things may fall on the same day
            <li key={index} className="flex gap-2">
              <span className="shrink-0 tabular-nums text-accent-text">
                {write(day, { day: '2-digit', month: '2-digit' })}
              </span>
              <span className="min-w-0 break-words text-text-main">{label}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  },
)

export const FIGURE_COMPONENTS = [Donut, Gauge, Heatmap, Calendar]
