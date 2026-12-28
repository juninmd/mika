import type { ReactNode } from 'react'
import { parseFencedContent } from '../lib/code-fence'
import { highlightText } from '../lib/highlight-text'
import { CodeBlock, InlineCode } from './CodeBlock'

/**
 * Renders `content` with **bold**, fenced ```code blocks and inline `code` spans for real (code is
 * monospace and copyable) instead of raw asterisks and backticks — shared by the chat history bubble and the speech-bubble
 * overlay (`compact`). Search highlighting only applies to plain-text segments.
 */
export function FencedText({
  content,
  highlight,
  highlightRegex,
  compact,
  escapes,
}: {
  content: string
  highlight?: string
  highlightRegex?: RegExp | null
  compact?: boolean
  escapes?: boolean
}): ReactNode {
  return parseFencedContent(content, { escapes }).map((block, blockIndex) => {
    if (block.type === 'code-block') {
      // biome-ignore lint/suspicious/noArrayIndexKey: blocks are a fresh, order-stable parse of `content` on every render.
      return <CodeBlock key={blockIndex} lang={block.lang} code={block.code} compact={compact} />
    }
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: same rationale as above.
      <span key={blockIndex}>
        {block.nodes.map((node, nodeIndex) => {
          // biome-ignore lint/suspicious/noArrayIndexKey: same rationale as above.
          if (node.type === 'code') return <InlineCode key={nodeIndex} value={node.value} />
          const Tag = node.type === 'strong' ? 'strong' : 'span'
          // biome-ignore lint/suspicious/noArrayIndexKey: same rationale as above.
          return <Tag key={nodeIndex}>{highlightText(node.value, highlight ?? '', highlightRegex ?? null)}</Tag>
        })}
      </span>
    )
  })
}
