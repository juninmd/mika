import { useI18n } from '../../hooks/useI18n'
import { CopyCodeBtn } from '../CodeBlock'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { fieldText, listOf, textOf, weekdayLabel } from './widget-data'
import { RIDE, SKY } from './widget-icons'

const skyOf = (name: string): keyof typeof SKY => (name in SKY ? (name as keyof typeof SKY) : 'cloud')

type WeatherProps = {
  place?: string
  temperature?: number
  condition?: string
  hint?: string
  days?: unknown
  weight?: number
}

const Weather = widgetComponent(
  desktopApi(
    'Weather',
    { place: PROP.text, temperature: PROP.number, condition: PROP.text },
    { hint: PROP.text, days: PROP.list },
  ),
  ({ props }: { props: WeatherProps }) => {
    const { t, locale } = useI18n()
    const degrees = (value: unknown) =>
      typeof value === 'number' ? `${Math.round(value).toLocaleString(locale)}°` : ''
    const now = skyOf(textOf(props.condition))
    const Now = SKY[now]
    const days = listOf(props.days) as Record<string, unknown>[]
    return (
      <div style={weightStyle(props.weight)} className="min-w-0">
        <div className="flex items-center gap-3">
          <Now size={40} aria-hidden="true" className="shrink-0 text-accent-text" />
          <div className="min-w-0 flex-1">
            <p className="break-words text-[13px] font-medium text-text-main">{props.place}</p>
            <p className="break-words text-caption text-text-muted">
              {t(`widgets.weather.${now}`)}
              {props.hint && ` · ${props.hint}`}
            </p>
          </div>
          <p className="shrink-0 text-3xl font-semibold tabular-nums text-text-main">{degrees(props.temperature)}</p>
        </div>
        {days.length > 0 && (
          <ul className="mt-3 flex justify-between gap-1 border-t border-border-subtle pt-2 text-center text-caption tabular-nums">
            {days.slice(0, 7).map((day, index) => {
              const sky = skyOf(fieldText(day, 'condition'))
              const Glyph = SKY[sky]
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a day is its position
                <li key={index} className="min-w-0 flex-1">
                  <p className="truncate text-text-muted">{weekdayLabel(fieldText(day, 'label'), locale)}</p>
                  <Glyph
                    size={16}
                    role="img"
                    aria-label={t(`widgets.weather.${sky}`)}
                    className="mx-auto my-1 text-text-main"
                  />
                  <p className="text-text-main">{degrees(day.max)}</p>
                  <p className="text-text-muted">{degrees(day.min)}</p>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    )
  },
)

type TripProps = {
  from?: string
  to?: string
  departs?: string
  arrives?: string
  mode?: string
  detail?: string
  weight?: number
}

const Trip = widgetComponent(
  desktopApi(
    'Trip',
    { from: PROP.text, to: PROP.text },
    { departs: PROP.text, arrives: PROP.text, mode: PROP.text, detail: PROP.text },
  ),
  ({ props }: { props: TripProps }) => {
    const Glyph = RIDE[props.mode ?? ''] ?? RIDE.car
    return (
      <div style={weightStyle(props.weight)} className="flex min-w-0 items-center gap-3">
        <TripEnd place={props.from} time={props.departs} />
        <div className="min-w-0 flex-1 text-center">
          <div aria-hidden="true" className="flex items-center gap-1.5 text-accent-text">
            <span className="h-px flex-1 bg-border-strong" />
            <Glyph size={16} />
            <span className="h-px flex-1 bg-border-strong" />
          </div>
          <p className="mt-1 break-words text-caption text-text-muted">{props.detail}</p>
        </div>
        <TripEnd place={props.to} time={props.arrives} right />
      </div>
    )
  },
)

function TripEnd({ place, time, right }: { place?: string; time?: string; right?: boolean }) {
  return (
    <div className={`min-w-0 max-w-[38%] ${right ? 'text-right' : ''}`}>
      <p className="break-words text-[13px] font-semibold text-text-main">{place}</p>
      <p className="text-caption tabular-nums text-text-muted">{time}</p>
    </div>
  )
}

type ScoreProps = {
  home?: string
  away?: string
  homeScore?: unknown
  awayScore?: unknown
  status?: string
  weight?: number
}

const Scoreboard = widgetComponent(
  desktopApi(
    'Scoreboard',
    { home: PROP.text, away: PROP.text, homeScore: PROP.list, awayScore: PROP.list },
    { status: PROP.text },
  ),
  ({ props }: { props: ScoreProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0 text-center">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <p className="min-w-0 break-words text-[13px] font-medium text-text-main">{props.home}</p>
        <p className="text-3xl font-semibold tabular-nums text-text-main">
          {textOf(props.homeScore)}
          <span className="px-2 text-xl text-text-muted">×</span>
          {textOf(props.awayScore)}
        </p>
        <p className="min-w-0 break-words text-[13px] font-medium text-text-main">{props.away}</p>
      </div>
      {props.status && <p className="mt-1 break-words text-caption text-text-muted">{props.status}</p>}
    </div>
  ),
)

type PriceProps = { value?: string; was?: string; label?: string; hint?: string; weight?: number }

const Price = widgetComponent(
  desktopApi('Price', { value: PROP.text }, { was: PROP.text, label: PROP.text, hint: PROP.text }),
  ({ props }: { props: PriceProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0">
      {props.label && <p className="break-words text-caption text-text-muted">{props.label}</p>}
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-semibold tabular-nums text-text-main">{props.value}</span>
        {props.was && <del className="text-[13px] tabular-nums text-text-muted">{props.was}</del>}
      </p>
      {props.hint && <p className="break-words text-caption text-ok">{props.hint}</p>}
    </div>
  ),
)

type ShortcutsProps = { items?: unknown; weight?: number }

const Shortcuts = widgetComponent(
  desktopApi('Shortcuts', { items: PROP.list }),
  ({ props }: { props: ShortcutsProps }) => (
    <dl style={weightStyle(props.weight)} className="min-w-0 space-y-2">
      {(listOf(props.items) as { keys?: unknown }[]).map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a row is its position
        <div key={index} className="flex min-w-0 items-center justify-between gap-3">
          <dt className="min-w-0 break-words text-[13px] text-text-main">{fieldText(item, 'label')}</dt>
          <dd className="flex shrink-0 gap-1">
            {listOf(item?.keys).map((key, position) => (
              <kbd
                // biome-ignore lint/suspicious/noArrayIndexKey: a chord may repeat a key
                key={position}
                className="rounded-md border border-b-2 border-border-strong bg-surface-raise px-1.5 py-0.5 font-mono text-micro text-text-main"
              >
                {textOf(key)}
              </kbd>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  ),
)

const HEX = /^#[0-9a-f]{6}$/i

type PaletteProps = { colors?: unknown; weight?: number }

/** The colors are the content here, so they come as written; only a plain hex reaches the style. */
const Palette = widgetComponent(desktopApi('Palette', { colors: PROP.list }), ({ props }: { props: PaletteProps }) => {
  const colors = listOf(props.colors).map((color) => ({ hex: fieldText(color, 'hex'), name: fieldText(color, 'name') }))
  return (
    <ul style={weightStyle(props.weight)} className="grid min-w-0 grid-cols-2 gap-2">
      {colors
        .filter(({ hex }) => HEX.test(hex))
        .map(({ hex, name }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a color may be there twice
          <li key={index} className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="size-8 shrink-0 rounded-lg border border-border-strong"
              style={{ backgroundColor: hex }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-caption text-text-main">{name}</span>
              <span className="block font-mono text-micro text-text-muted">{hex}</span>
            </span>
            <CopyCodeBtn code={hex} />
          </li>
        ))}
    </ul>
  )
})

export const FACT_COMPONENTS = [Weather, Trip, Scoreboard, Price, Shortcuts, Palette]
