import { StatusPill } from '@mika/sdk-ui/settings'
import { ChevronRight, CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from 'lucide-react'
import { CodeBlock as CopyableCode } from '../CodeBlock'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { fieldText, listOf, textOf } from './widget-data'
import { widgetIcon } from './widget-icons'

type Tone = 'ok' | 'warn' | 'danger' | 'info'

const CALLOUT: Record<Tone, { icon: LucideIcon; box: string; ink: string }> = {
  ok: { icon: CircleCheck, box: 'border-ok-rim bg-ok-soft', ink: 'text-ok' },
  warn: { icon: TriangleAlert, box: 'border-warn-rim bg-warn-soft', ink: 'text-warn' },
  danger: { icon: CircleAlert, box: 'border-danger-rim bg-danger-soft', ink: 'text-danger' },
  info: { icon: Info, box: 'border-info-rim bg-info-soft', ink: 'text-info' },
}
const PILL = { ok: 'ok', warn: 'warn', danger: 'error' } as const

type BadgeProps = { text?: string; tone?: string }

const Badge = widgetComponent(
  desktopApi('Badge', { text: PROP.text }, { tone: PROP.text }),
  ({ props }: { props: BadgeProps }) => (
    <StatusPill variant={PILL[props.tone as keyof typeof PILL] ?? 'inactive'} label={textOf(props.text)} />
  ),
)

type CalloutProps = { text?: string; title?: string; tone?: string; weight?: number }

const Callout = widgetComponent(
  desktopApi('Callout', { text: PROP.text }, { title: PROP.text, tone: PROP.text }),
  ({ props }: { props: CalloutProps }) => {
    const { icon: Glyph, box, ink } = CALLOUT[props.tone as Tone] ?? CALLOUT.info
    return (
      <div
        role="note"
        style={weightStyle(props.weight)}
        className={`flex min-w-0 gap-2.5 rounded-xl border p-3 ${box}`}
      >
        <Glyph size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${ink}`} />
        <div className="min-w-0 break-words text-[13px] text-text-main">
          {props.title && <p className="font-semibold">{props.title}</p>}
          <p className="whitespace-pre-wrap">{props.text}</p>
        </div>
      </div>
    )
  },
)

type ListItemProps = {
  title?: string
  subtitle?: string
  detail?: string
  icon?: string
  action?: () => unknown
  weight?: number
}

/** A row of a list: an e-mail, a file, a search result. With an action, the whole row is the button. */
const ListItem = widgetComponent(
  desktopApi(
    'ListItem',
    { title: PROP.text },
    { subtitle: PROP.text, detail: PROP.text, icon: PROP.text, action: PROP.action },
  ),
  ({ props }: { props: ListItemProps }) => {
    const Glyph = props.icon ? widgetIcon(props.icon) : null
    const row = (
      <>
        {Glyph && (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
            <Glyph size={16} aria-hidden="true" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-[13px] font-medium text-text-main">{props.title}</span>
          {props.subtitle && (
            <span className="line-clamp-2 break-words text-caption text-text-muted">{props.subtitle}</span>
          )}
        </span>
        {props.detail && <span className="shrink-0 text-caption tabular-nums text-text-muted">{props.detail}</span>}
      </>
    )
    if (!props.action)
      return (
        <div style={weightStyle(props.weight)} className="flex min-w-0 items-center gap-3 py-1">
          {row}
        </div>
      )
    return (
      <button
        type="button"
        onClick={() => void props.action?.()}
        style={weightStyle(props.weight)}
        className="flex w-full min-w-0 items-center gap-3 rounded-xl py-1.5 text-left transition-colors hover:bg-surface-raise focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {row}
        <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-text-muted" />
      </button>
    )
  },
)

/** Facts of one thing, each with its name: an order, a flight, a file. */
const Details = widgetComponent(
  desktopApi('Details', { items: PROP.list }),
  ({ props }: { props: { items?: unknown; weight?: number } }) => (
    <dl style={weightStyle(props.weight)} className="min-w-0 divide-y divide-border-subtle">
      {listOf(props.items).map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the position is the identity, two facts may read the same
        <div key={index} className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="shrink-0 text-caption text-text-muted">{fieldText(item, 'label')}</dt>
          <dd className="min-w-0 break-words text-right text-[13px] text-text-main">{fieldText(item, 'value')}</dd>
        </div>
      ))}
    </dl>
  ),
)

type TableProps = { columns?: unknown; rows?: unknown; weight?: number }

const Table = widgetComponent(
  desktopApi('Table', { columns: PROP.list, rows: PROP.list }),
  ({ props }: { props: TableProps }) => {
    const rows = listOf(props.rows).map(listOf)
    // Numbers line up by their units; a column with any word in it reads from the left.
    const align = (column: number) =>
      rows.length > 0 && rows.every((row) => typeof row[column] === 'number') ? 'text-right tabular-nums' : 'text-left'
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr>
              {listOf(props.columns).map((column, index) => (
                <th
                  // biome-ignore lint/suspicious/noArrayIndexKey: a column is its position
                  key={index}
                  scope="col"
                  className={`border-b border-border-strong py-1.5 pr-3 text-caption font-medium text-text-muted last:pr-0 ${align(index)}`}
                >
                  {textOf(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the rows come whole with each change of the card
              <tr key={index} className="border-b border-border-subtle last:border-0">
                {row.map((cell, column) => (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: a cell is its column
                    key={column}
                    className={`py-1.5 pr-3 align-top text-text-main last:pr-0 ${align(column)}`}
                  >
                    {textOf(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  },
)

type CodeProps = { code?: string; language?: string }

const CodeBlock = widgetComponent(
  desktopApi('CodeBlock', { code: PROP.text }, { language: PROP.text }),
  ({ props }: { props: CodeProps }) => <CopyableCode lang={props.language || null} code={textOf(props.code)} />,
)

export const CONTENT_COMPONENTS = [Badge, Callout, ListItem, Details, Table, CodeBlock]
