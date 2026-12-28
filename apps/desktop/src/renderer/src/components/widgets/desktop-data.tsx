import { StatTile, type StatTone } from '@mika/sdk-ui/settings'
import { Check, Circle, CircleAlert, CircleDot, type LucideIcon, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { countdownText, fieldText, listOf, percentOf, textOf } from './widget-data'

const STAT_TONES = new Set<string>(['ok', 'warn', 'danger'])

type StatProps = { label?: string; value?: unknown; hint?: string; tone?: string; weight?: number }

/** `weight` is on the wrapper, so several in a Row share its width. */
const Stat = widgetComponent(
  desktopApi('Stat', { label: PROP.text, value: PROP.list }, { hint: PROP.text, tone: PROP.text }),
  ({ props }: { props: StatProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0">
      <StatTile
        label={textOf(props.label)}
        value={textOf(props.value)}
        hint={props.hint}
        tone={STAT_TONES.has(props.tone ?? '') ? (props.tone as StatTone) : 'neutral'}
      />
    </div>
  ),
)

type ProgressProps = { label?: string; value?: number; max?: number; weight?: number }

const Progress = widgetComponent(
  desktopApi('Progress', { label: PROP.text, value: PROP.number }, { max: PROP.number }),
  ({ props }: { props: ProgressProps }) => {
    const percent = Math.round(percentOf(props.value ?? 0, 0, props.max ?? 100))
    return (
      <div style={weightStyle(props.weight)} className="min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words text-[13px] text-text-main">{props.label}</span>
          <span className="shrink-0 text-caption tabular-nums text-text-muted">{percent}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={props.label}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-raise-strong"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    )
  },
)

function Stars({ className }: { className: string }) {
  return (
    <span className={`flex w-max ${className}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} size={16} className="shrink-0 fill-current p-px" />
      ))}
    </span>
  )
}

type RatingProps = { value?: number; label?: string }

/** Out of five, with the number written: a tenth of a star is not something to read by eye. */
const Rating = widgetComponent(
  desktopApi('Rating', { value: PROP.number }, { label: PROP.text }),
  ({ props }: { props: RatingProps }) => {
    const { locale } = useI18n()
    const value = Math.min(5, Math.max(0, props.value ?? 0))
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="relative shrink-0">
          <Stars className="text-border-strong" />
          <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${value * 20}%` }}>
            <Stars className="text-warn" />
          </span>
        </span>
        <span className="text-caption tabular-nums text-text-main">{value.toLocaleString(locale)}/5</span>
        {props.label && <span className="min-w-0 break-words text-caption text-text-muted">{props.label}</span>}
      </div>
    )
  },
)

const STEP: Record<
  string,
  { icon: LucideIcon; ink: string; said?: 'widgets.state.done' | 'widgets.state.running' | 'widgets.state.failed' }
> = {
  done: { icon: Check, ink: 'text-ok', said: 'widgets.state.done' },
  current: { icon: CircleDot, ink: 'text-accent-text', said: 'widgets.state.running' },
  failed: { icon: CircleAlert, ink: 'text-danger', said: 'widgets.state.failed' },
  pending: { icon: Circle, ink: 'text-text-muted' },
}

/** Things in order: a plan, a delivery, an agenda. */
const Timeline = widgetComponent(
  desktopApi('Timeline', { items: PROP.list }),
  ({ props }: { props: { items?: unknown; weight?: number } }) => {
    const { t } = useI18n()
    return (
      <ol style={weightStyle(props.weight)} className="min-w-0">
        {listOf(props.items).map((item, index) => {
          const { icon: Glyph, ink, said } = STEP[fieldText(item, 'state')] ?? STEP.pending
          const [time, detail] = [fieldText(item, 'time'), fieldText(item, 'detail')]
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a step is its position
            <li key={index} className="group relative flex min-w-0 gap-3 pb-3 last:pb-0">
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-[7px] top-5 w-px bg-border-strong group-last:hidden"
              />
              <Glyph size={15} aria-hidden="true" className={`mt-0.5 shrink-0 ${ink}`} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-[13px] text-text-main">
                  {fieldText(item, 'title')}
                  {said && <span className="sr-only"> ({t(said)})</span>}
                </p>
                {detail && <p className="break-words text-caption text-text-muted">{detail}</p>}
              </div>
              {time && <span className="shrink-0 text-caption tabular-nums text-text-muted">{time}</span>}
            </li>
          )
        })}
      </ol>
    )
  },
)

const secondsUntil = (until: string) => Math.ceil((Date.parse(until) - Date.now()) / 1000)

function useSecondsUntil(until: string): number {
  const [seconds, setSeconds] = useState(() => secondsUntil(until))
  useEffect(() => {
    const tick = () => setSeconds(secondsUntil(until))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [until])
  return seconds
}

/** What cannot be read as a date is shown as it came: "time's up" would be a lie. */
function countdownLine(until: string, seconds: number, locale: string, over: string): string {
  if (Number.isNaN(seconds)) return until
  return seconds > 0 ? countdownText(seconds, locale) : over
}

type CountdownProps = { until?: string; label?: string; weight?: number }

/** Counts against the clock of the computer, not from when it was drawn: a reloaded window stays right. */
const Countdown = widgetComponent(
  desktopApi('Countdown', { until: PROP.text }, { label: PROP.text }),
  ({ props }: { props: CountdownProps }) => {
    const { t, locale } = useI18n()
    const until = textOf(props.until)
    const seconds = useSecondsUntil(until)
    return (
      // A timer is silent for screen readers by default; the card around it is a live region.
      <div role="timer" aria-live="off" style={weightStyle(props.weight)} className="min-w-0">
        {props.label && <p className="break-words text-caption text-text-muted">{props.label}</p>}
        <p className="text-2xl font-semibold tabular-nums text-text-main">
          {countdownLine(until, seconds, locale, t('widgets.countdown.over'))}
        </p>
      </div>
    )
  },
)

/** The other way around: how long something has been going, from the moment it started (epoch in ms). */
const Elapsed = widgetComponent(
  desktopApi('Elapsed', { since: PROP.number }, { label: PROP.text }),
  ({ props }: { props: { since?: number; label?: string; weight?: number } }) => {
    const { locale } = useI18n()
    const started = new Date(props.since ?? Number.NaN)
    const seconds = -useSecondsUntil(Number.isNaN(started.getTime()) ? '' : started.toISOString())
    if (Number.isNaN(seconds)) return null
    return (
      <p
        role="timer"
        aria-live="off"
        style={weightStyle(props.weight)}
        className="min-w-0 text-caption text-text-muted"
      >
        {props.label}{' '}
        <span className="font-semibold tabular-nums text-text-main">{countdownText(Math.max(0, seconds), locale)}</span>
      </p>
    )
  },
)

export const DATA_COMPONENTS = [Stat, Progress, Rating, Timeline, Countdown, Elapsed]
