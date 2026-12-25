import { marked, type Token, type Tokens } from 'marked'
import { Fragment, memo, type ReactNode } from 'react'
import { CopyCodeBtn } from '../../src/components/CodeBlock'
import { withPositionalKeys } from '../../src/lib/positional-keys'

/**
 * Agent text is untrusted, so tokens become React elements and never HTML: raw tags show as text,
 * images are not fetched, and a link shows its address instead of navigating the app window.
 */
type Render = (token: never) => ReactNode

const INLINE: Record<string, Render> = {
  strong: (token: Tokens.Strong) => <strong className="font-semibold">{inline(token.tokens)}</strong>,
  em: (token: Tokens.Em) => <em>{inline(token.tokens)}</em>,
  del: (token: Tokens.Del) => <del>{inline(token.tokens)}</del>,
  br: () => <br />,
  codespan: (token: Tokens.Codespan) => (
    <code className="rounded-md bg-surface-raise px-1.5 py-0.5 font-mono text-caption">{token.text}</code>
  ),
  link: (token: Tokens.Link) => (
    <span className="text-accent-text underline underline-offset-2" title={token.href}>
      {inline(token.tokens)}
      {token.text !== token.href && <span className="text-text-muted"> ({token.href})</span>}
    </span>
  ),
  image: (token: Tokens.Image) => token.text || token.href,
}

const HEADING_CLASS = 'font-semibold text-text-main'

const BLOCK: Record<string, Render> = {
  space: () => null,
  hr: () => <hr className="border-border-subtle" />,
  paragraph: (token: Tokens.Paragraph) => <p>{inline(token.tokens)}</p>,
  heading: (token: Tokens.Heading) => (
    <p className={`${HEADING_CLASS} ${token.depth <= 2 ? 'text-lg' : 'text-sm'}`}>{inline(token.tokens)}</p>
  ),
  blockquote: (token: Tokens.Blockquote) => (
    <blockquote className="space-y-2 border-l-2 border-border-strong pl-3 text-text-muted">
      {blocks(token.tokens)}
    </blockquote>
  ),
  code: (token: Tokens.Code) => (
    <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface-sunken">
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle py-1 pl-3 pr-1.5">
        <span className="truncate font-mono text-caption text-text-muted">{token.lang}</span>
        <CopyCodeBtn code={token.text} />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-caption leading-relaxed">{token.text}</pre>
    </div>
  ),
  list: (token: Tokens.List) => {
    const Tag = token.ordered ? 'ol' : 'ul'
    return (
      <Tag
        className={`space-y-1 pl-5 ${token.ordered ? 'list-decimal' : 'list-disc'}`}
        start={Number(token.start) || undefined}
      >
        {withPositionalKeys(token.items, () => 'item').map(({ key, item }) => (
          <li key={key}>{blocks(item.tokens)}</li>
        ))}
      </Tag>
    )
  },
  table: (token: Tokens.Table) => (
    <div className="overflow-x-auto rounded-xl border border-border-subtle">
      <table className="w-full text-left text-caption">
        <thead className="bg-surface-raise">
          <TableRow tag="th" cells={token.header} />
        </thead>
        <tbody>
          {withPositionalKeys(token.rows, () => 'row').map(({ key, item }) => (
            <TableRow key={key} tag="td" cells={item} />
          ))}
        </tbody>
      </table>
    </div>
  ),
}

function TableRow({ tag: Tag, cells }: { tag: 'th' | 'td'; cells: Tokens.TableCell[] }) {
  return (
    <tr className="border-t border-border-subtle first:border-t-0">
      {withPositionalKeys(cells, () => 'cell').map(({ key, item }) => (
        <Tag key={key} className="px-3 py-1.5 font-normal">
          {inline(item.tokens)}
        </Tag>
      ))}
    </tr>
  )
}

function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name] ?? '')
}
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

function plain(token: Token): ReactNode {
  if ('tokens' in token && token.tokens) return inline(token.tokens)
  return decodeEntities('text' in token ? token.text : token.raw)
}

const renderAll = (tokens: Token[], renderers: Record<string, Render>): ReactNode =>
  withPositionalKeys(tokens, (token) => token.type).map(({ key, item }) => {
    const render = renderers[item.type] ?? INLINE[item.type]
    return <Fragment key={key}>{render ? render(item as never) : plain(item)}</Fragment>
  })

function inline(tokens: Token[]): ReactNode {
  return renderAll(tokens, INLINE)
}

function blocks(tokens: Token[]): ReactNode {
  return renderAll(tokens, BLOCK)
}

export const AcpMarkdown = memo(function AcpMarkdown({ text }: { text: string }) {
  return (
    <div className="space-y-3 break-words text-sm leading-relaxed text-text-main">
      {blocks(marked.lexer(text, { gfm: true, breaks: true }))}
    </div>
  )
})
