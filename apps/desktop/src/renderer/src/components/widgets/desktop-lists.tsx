import { Check, File, Folder, ThumbsDown, ThumbsUp } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { CopyCodeBtn } from '../CodeBlock'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { fieldText, listOf, textOf } from './widget-data'
import { fileTree } from './widget-shapes'

type ChecklistProps = { items?: unknown; value?: unknown; setValue?: (done: string[]) => void; weight?: number }

/** `value` holds what is ticked, in the data of the card, so a button can send it back to her. */
const Checklist = widgetComponent(
  desktopApi('Checklist', { items: PROP.list, value: PROP.list }),
  ({ props }: { props: ChecklistProps }) => {
    const items = listOf(props.items).map(textOf)
    const done = listOf(props.value).map(textOf)
    const flip = (item: string) =>
      props.setValue?.(done.includes(item) ? done.filter((other) => other !== item) : [...done, item])
    return (
      <div style={weightStyle(props.weight)} className="min-w-0">
        <p aria-hidden="true" className="text-right text-caption tabular-nums text-text-muted">
          {items.filter((item) => done.includes(item)).length}/{items.length}
        </p>
        {items.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={done.includes(item)}
            onClick={() => flip(item)}
            className="group flex w-full min-w-0 items-start gap-2.5 rounded-lg py-1.5 text-left text-[13px] text-text-main hover:bg-surface-raise focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-pressed:text-text-muted"
          >
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-border-strong group-aria-pressed:border-accent-rim group-aria-pressed:bg-accent-soft">
              {done.includes(item) && <Check size={12} aria-hidden="true" className="text-accent-text" />}
            </span>
            <span className="min-w-0 break-words group-aria-pressed:line-through">{item}</span>
          </button>
        ))}
      </div>
    )
  },
)

type ListProps = { items?: unknown; weight?: number }

/** Things in order of merit; the first three stand out. */
const Ranking = widgetComponent(desktopApi('Ranking', { items: PROP.list }), ({ props }: { props: ListProps }) => (
  <ol style={weightStyle(props.weight)} className="min-w-0 space-y-2">
    {listOf(props.items).map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
      <li key={index} className="flex min-w-0 items-center gap-3">
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-semibold tabular-nums ${
            index < 3 ? 'bg-accent-soft text-accent-text' : 'bg-surface-raise text-text-muted'
          }`}
        >
          {index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[13px] text-text-main">{fieldText(item, 'title')}</span>
          <span className="block break-words text-caption text-text-muted">{fieldText(item, 'detail')}</span>
        </span>
        <span className="shrink-0 text-[13px] font-medium tabular-nums text-text-main">{fieldText(item, 'value')}</span>
      </li>
    ))}
  </ol>
))

type ProsConsProps = { pros?: unknown; cons?: unknown; weight?: number }

const ProsCons = widgetComponent(
  desktopApi('ProsCons', { pros: PROP.list, cons: PROP.list }),
  ({ props }: { props: ProsConsProps }) => {
    const { t } = useI18n()
    const sides = [
      { title: t('widgets.prosCons.pros'), items: props.pros, icon: ThumbsUp, ink: 'text-ok' },
      { title: t('widgets.prosCons.cons'), items: props.cons, icon: ThumbsDown, ink: 'text-danger' },
    ]
    return (
      <div style={weightStyle(props.weight)} className="grid min-w-0 grid-cols-2 gap-4">
        {sides.map(({ title, items, icon: Glyph, ink }) => (
          <section key={title} className="min-w-0">
            <p className={`mb-1.5 flex items-center gap-1.5 text-caption font-semibold ${ink}`}>
              <Glyph size={13} aria-hidden="true" />
              {title}
            </p>
            <ul className="space-y-1.5">
              {listOf(items).map((item, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the text is all there is, and may repeat
                <li key={index} className="break-words text-[13px] text-text-main">
                  {textOf(item)}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    )
  },
)

type FileTreeProps = { paths?: unknown; weight?: number }

const FileTree = widgetComponent(
  desktopApi('FileTree', { paths: PROP.list }),
  ({ props }: { props: FileTreeProps }) => (
    <ul style={weightStyle(props.weight)} className="min-w-0 space-y-1 font-mono text-xs text-text-main">
      {fileTree(listOf(props.paths).map(textOf)).map(({ path, name, depth, folder }) => {
        const Glyph = folder ? Folder : File
        return (
          <li key={path} title={path} className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: depth * 14 }}>
            <Glyph
              size={13}
              aria-hidden="true"
              className={`shrink-0 ${folder ? 'text-accent-text' : 'text-text-muted'}`}
            />
            <span className="truncate">{folder ? `${name}/` : name}</span>
          </li>
        )
      })}
    </ul>
  ),
)

const DIFF_LINE: Record<string, string> = {
  '+': 'bg-ok-soft text-ok',
  '-': 'bg-danger-soft text-danger',
  '@': 'text-text-muted',
}

type DiffProps = { code?: string; file?: string; weight?: number }

/** What changed in a text or a file, in the unified form: the sign of the line says it, not only the color. */
const Diff = widgetComponent(
  desktopApi('Diff', { code: PROP.text }, { file: PROP.text }),
  ({ props }: { props: DiffProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0 overflow-hidden rounded-lg border border-border-subtle">
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-surface-raise px-2 py-1">
        <span className="truncate font-mono text-micro text-text-muted">{props.file || 'diff'}</span>
        <CopyCodeBtn code={textOf(props.code)} />
      </div>
      <pre className="overflow-x-auto py-1 font-mono text-xs leading-relaxed text-text-main">
        <code className="block w-max min-w-full">
          {textOf(props.code)
            .split('\n')
            .map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a line is its position
              <span key={index} className={`block px-2.5 ${DIFF_LINE[line[0]] ?? ''}`}>
                {line || ' '}
              </span>
            ))}
        </code>
      </pre>
    </div>
  ),
)

export const LIST_COMPONENTS = [Checklist, Ranking, ProsCons, FileTree, Diff]
