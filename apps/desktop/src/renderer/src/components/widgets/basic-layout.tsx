import {
  AudioPlayerApi,
  CardApi,
  ColumnApi,
  DividerApi,
  IconApi,
  ImageApi,
  ListApi,
  RowApi,
  TextApi,
  VideoApi,
} from '@a2ui/web_core/catalogs/basic/v1'
import type { CSSProperties, ReactNode } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { FencedText } from '../FencedText'
import { widgetComponent } from './widget-component'
import { widgetIcon } from './widget-icons'

type Child = string | { id: string; basePath: string }
type BuildChild = (id: string, basePath?: string) => ReactNode

const JUSTIFY: Record<string, string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  spaceBetween: 'justify-between',
  spaceAround: 'justify-around',
  spaceEvenly: 'justify-evenly',
  stretch: 'justify-stretch',
}
const ALIGN: Record<string, string> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
}

/** `weight` of the catalog: the share of a Row or Column a component takes. */
export const weightStyle = (weight?: number): CSSProperties | undefined => (weight ? { flex: weight } : undefined)

function children(list: Child[] | undefined, buildChild: BuildChild): ReactNode[] {
  return (list ?? []).map((child) =>
    typeof child === 'string' ? buildChild(child) : buildChild(child.id, child.basePath),
  )
}

/** The specification lets a Text carry simple Markdown; a heading is a line in bold on a card this small. */
const headingsAsBold = (text: string) =>
  text.replace(/^#{1,6}\s+(.+)$/gm, (_, heading: string) => `**${heading.replaceAll('**', '')}**`)

const Text = widgetComponent(TextApi, ({ props }) => {
  const text = String(props.text ?? '')
  if (!text) return null
  return (
    <div
      style={weightStyle(props.weight)}
      className={`min-w-0 whitespace-pre-wrap break-words ${
        props.variant === 'caption' ? 'text-caption text-text-muted' : 'text-[13px] text-text-main'
      }`}
    >
      <FencedText content={headingsAsBold(text)} compact escapes />
    </div>
  )
})

const Icon = widgetComponent(IconApi, ({ props }) => {
  const name = props.name as unknown
  if (typeof name !== 'string') {
    const path = (name as { svgPath?: string } | undefined)?.svgPath ?? ''
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0 fill-current text-accent-text">
        <path d={path} />
      </svg>
    )
  }
  const Glyph = widgetIcon(name)
  return <Glyph size={16} aria-hidden="true" className="shrink-0 text-accent-text" />
})

/**
 * Only images that came inside the message. The address of a remote one was chosen by the model, maybe
 * out of an e-mail: loading it would tell its sender the message was read (the app's CSP blocks it too).
 */
const Image = widgetComponent(ImageApi, ({ props }) => {
  const { t } = useI18n()
  const url = String(props.url ?? '')
  if (!url.startsWith('data:image/'))
    return <p className="text-caption text-text-muted">{props.description || t('widgets.imageBlocked')}</p>
  const round = props.variant === 'avatar' ? 'size-9 rounded-full object-cover' : 'max-h-48 rounded-lg'
  return <img src={url} alt={props.description ?? ''} className={round} style={weightStyle(props.weight)} />
})

/** Same rule as images: the media stays out, its description stays in. */
const Video = widgetComponent(VideoApi, () => {
  const { t } = useI18n()
  return <p className="text-caption text-text-muted">{t('widgets.imageBlocked')}</p>
})

const AudioPlayer = widgetComponent(AudioPlayerApi, ({ props }) => {
  const { t } = useI18n()
  return <p className="text-caption text-text-muted">{props.description || t('widgets.imageBlocked')}</p>
})

const Row = widgetComponent(RowApi, ({ props, buildChild }) => (
  <div
    style={weightStyle(props.weight)}
    className={`flex min-w-0 flex-wrap gap-2 ${JUSTIFY[props.justify ?? 'start']} ${ALIGN[props.align ?? 'center']}`}
  >
    {children(props.children as Child[], buildChild)}
  </div>
))

const Column = widgetComponent(ColumnApi, ({ props, buildChild }) => (
  <div
    style={weightStyle(props.weight)}
    className={`flex min-w-0 flex-col gap-2 ${JUSTIFY[props.justify ?? 'start']} ${ALIGN[props.align ?? 'stretch']}`}
  >
    {children(props.children as Child[], buildChild)}
  </div>
))

const List = widgetComponent(ListApi, ({ props, buildChild }) => {
  const across = props.direction === 'horizontal'
  return (
    <ul
      style={weightStyle(props.weight)}
      className={`flex min-w-0 gap-2 ${across ? 'overflow-x-auto' : 'flex-col'} ${ALIGN[props.align ?? 'stretch']}`}
    >
      {children(props.children as Child[], buildChild).map((child, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the position is the identity, it is the data path of the item
        <li key={index} className="min-w-0">
          {child}
        </li>
      ))}
    </ul>
  )
})

/** The surface is already a card (`WidgetCard`): one inside it is a quieter group, not another panel. */
const Card = widgetComponent(CardApi, ({ props, buildChild, context }) => {
  const child = props.child ? buildChild(props.child) : null
  if (context.componentModel.id === 'root') return <>{child}</>
  return (
    <div
      style={weightStyle(props.weight)}
      className="min-w-0 rounded-xl border border-border-subtle bg-surface-raise p-3"
    >
      {child}
    </div>
  )
})

const Divider = widgetComponent(DividerApi, ({ props }) => (
  <hr
    aria-orientation={props.axis === 'vertical' ? 'vertical' : undefined}
    className={props.axis === 'vertical' ? 'h-5 border-l border-border-subtle' : 'w-full border-t border-border-subtle'}
  />
))

export const LAYOUT_COMPONENTS = [Text, Icon, Image, Video, AudioPlayer, Row, Column, List, Card, Divider]
