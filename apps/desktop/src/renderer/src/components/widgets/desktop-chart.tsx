import { type PointerEvent, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { barShapes, type ChartPoint, chartDecimals, chartPoints, dayLabel, percentOf, textOf } from './widget-data'

type ChartProps = { points?: unknown; kind?: string; label?: string; unit?: string; weight?: number }
type Drawing = { points: ChartPoint[]; label: string; write: (value: number) => string }

/** One series: bars to compare things, a line for how one thing changed. */
export const Chart = widgetComponent(
  desktopApi('Chart', { points: PROP.list }, { kind: PROP.text, label: PROP.text, unit: PROP.text }),
  ({ props }: { props: ChartProps }) => {
    const { locale } = useI18n()
    const points = chartPoints(props.points).map((point) => ({ ...point, label: dayLabel(point.label, locale) }))
    if (points.length === 0) return null
    const unit = textOf(props.unit)
    const maximumFractionDigits = chartDecimals(points)
    const write = (value: number) => `${value.toLocaleString(locale, { maximumFractionDigits })}${unit && ` ${unit}`}`
    const Drawing = props.kind === 'line' && points.length > 1 ? Line : Bars
    return (
      <figure style={weightStyle(props.weight)} className="min-w-0">
        <Drawing points={points} label={textOf(props.label)} write={write} />
      </figure>
    )
  },
)

/** On its side, with the value written: names fit and nothing depends on a tooltip. */
function Bars({ points, label, write }: Drawing) {
  const shapes = barShapes(points)
  return (
    <>
      {label && <figcaption className="mb-2 text-caption text-text-muted">{label}</figcaption>}
      <ul className="space-y-2">
        {points.map((point, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two bars may have the same name
          <li key={index}>
            <div className="flex items-baseline justify-between gap-3 text-caption">
              <span className="min-w-0 break-words text-text-main">{point.label}</span>
              <span className="shrink-0 tabular-nums text-text-main">{write(point.value)}</span>
            </div>
            <div aria-hidden="true" className="relative mt-1 h-2">
              <span
                className={`absolute inset-y-0 bg-accent ${point.value < 0 ? 'rounded-l-sm' : 'rounded-r-sm'}`}
                style={{ left: `${shapes[index].left}%`, width: `${shapes[index].width}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The slider under the pointer reads one point at a time, with the mouse or the arrow keys. */
function Line({ points, label, write }: Drawing) {
  const last = points.length - 1
  const [picked, setPicked] = useState(last)
  const current = Math.min(picked, last)
  const values = points.map((point) => point.value)
  const [min, max] = [Math.min(...values), Math.max(...values)]
  const x = (index: number) => (index / last) * 100
  const y = (value: number) => (max > min ? 100 - percentOf(value, min, max) : 50)
  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setPicked(Math.round((percentOf(event.clientX - box.left, 0, box.width) / 100) * last))
  }
  const read = `${points[current].label}: ${write(points[current].value)}`
  return (
    <>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-caption">
        <span className="min-w-0 break-words text-text-muted">{label}</span>
        <span className="shrink-0 tabular-nums text-text-main">{read}</span>
      </figcaption>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex shrink-0 flex-col justify-between text-right text-caption leading-none tabular-nums text-text-muted"
        >
          <span>{write(max)}</span>
          {max > min && <span>{write(min)}</span>}
        </div>
        <div
          onPointerMove={follow}
          className="relative h-24 min-w-0 flex-1 rounded-md border-y border-border-subtle has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus"
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute inset-0 size-full overflow-visible"
          >
            <polyline
              points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')}
              vectorEffect="non-scaling-stroke"
              className="fill-none stroke-accent stroke-2 [stroke-linejoin:round]"
            />
          </svg>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-px bg-border-strong"
            style={{ left: `${x(current)}%` }}
          />
          <span
            aria-hidden="true"
            className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-popover"
            style={{ left: `${x(current)}%`, top: `${y(points[current].value)}%` }}
          />
          <input
            type="range"
            min={0}
            max={last}
            value={current}
            onChange={(event) => setPicked(Number(event.target.value))}
            aria-label={label || read}
            aria-valuetext={read}
            className="absolute inset-0 size-full cursor-crosshair opacity-0"
          />
        </div>
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between gap-3 text-caption text-text-muted">
        <span>{points[0].label}</span>
        <span>{points[last].label}</span>
      </div>
    </>
  )
}
