import { toDisplayError, useCopyToClipboard } from '@mika/sdk-ui'
import { AlertCircle, Check, Copy, Flag, Mic, RefreshCw } from 'lucide-react'
import { memo, useCallback } from 'react'
import { useI18n } from '../hooks/useI18n'
import { highlightText } from '../lib/highlight-text'
import { withPositionalKeys } from '../lib/positional-keys'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useUIStore } from '../store/useUIStore'
import { ChatHistoryTools } from './chat-history-tools'
import type { ChatHistoryMessage } from './chat-history-utils'
import { FencedText } from './FencedText'
import { SparkIcon } from './Icons'
import { SelfiePhotos } from './selfie/SelfiePhotos'

type Message = ChatHistoryMessage

// Re-exported for chat-history-components.tsx's barrel — the function itself now lives in
// lib/highlight-text.tsx so FencedText can import it without a circular dependency on this file.
export { highlightText }

const MESSAGE_SNIPPET_MAX_LENGTH = 40

function buildMessageSnippet(content: string): string {
  const trimmed = content.trim()
  if (!trimmed) return ''
  return trimmed.length > MESSAGE_SNIPPET_MAX_LENGTH ? `${trimmed.slice(0, MESSAGE_SNIPPET_MAX_LENGTH)}...` : trimmed
}

function withMessageSnippet(label: string, content: string): string {
  const snippet = buildMessageSnippet(content)
  return snippet ? `${label}: ${snippet}` : label
}

const ACTION_BTN_CLASS =
  'inline-flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-raise-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function CopyMessageBtn({ content }: { content: string }) {
  const { t } = useI18n()
  const { copied, copy } = useCopyToClipboard()

  const handleCopy = useCallback(() => {
    copy(content).catch((err) => rendererLog.warn('Copy failed:', err))
  }, [content, copy])

  const label = withMessageSnippet(copied ? t('button.copied') : t('button.copy'), content)

  return (
    <button type="button" onClick={handleCopy} className={ACTION_BTN_CLASS} title={label} aria-label={label}>
      {copied ? (
        <Check className="mm-swap h-3.5 w-3.5 text-ok" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  )
}

/** Saves the response as a local report (`reports/<ts>.json`); nothing leaves this computer. */
function ReportMessageBtn({ content }: { content: string }) {
  const { t } = useI18n()
  const label = withMessageSnippet(t('button.report'), content)

  const handleReport = useCallback(() => {
    const { addNotification } = useUIStore.getState()
    getElectronApi()
      .runtime.reportChatResponse(content)
      .then(({ file }) => addNotification('success', t('shell.history.reportSaved', { file })))
      .catch((error) => {
        rendererLog.warn('Report failed:', error)
        addNotification('error', toDisplayError(error, t('shell.history.reportError')))
      })
  }, [content, t])

  return (
    <button type="button" onClick={handleReport} className={ACTION_BTN_CLASS} title={label} aria-label={label}>
      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
}

function RegenerateMessageBtn({ content, onRegenerate }: { content: string; onRegenerate: () => void }) {
  const { t } = useI18n()
  const label = withMessageSnippet(t('button.regenerate'), content)

  return (
    <button type="button" onClick={onRegenerate} className={ACTION_BTN_CLASS} title={label} aria-label={label}>
      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
}

function getRoleMeta(
  role: string,
  t: (k: 'shell.history.roleUser' | 'shell.history.roleSystem' | 'shell.history.roleMika') => string,
) {
  if (role === 'system') {
    return {
      label: t('shell.history.roleSystem'),
      labelClass: 'text-danger',
      style: 'w-full text-center border-danger-rim/35 bg-danger-soft/45 rounded-2xl',
      justify: 'justify-center w-full',
      textClass: 'text-danger tabular-nums text-caption',
    }
  }
  if (role === 'user') {
    return {
      label: t('shell.history.roleUser'),
      labelClass: 'text-info',
      style: 'max-w-[86%] rounded-2xl rounded-br-md border border-info-rim/35 bg-info-soft/55',
      justify: 'justify-end',
      textClass: 'text-text-main/95',
    }
  }
  return {
    label: t('shell.history.roleMika'),
    labelClass: 'text-accent',
    style: 'max-w-[86%] rounded-2xl rounded-bl-md border border-accent-rim/25 bg-surface-raise/70',
    justify: 'justify-start',
    textClass: 'text-text-main/95',
  }
}

export const MessageBubble = memo(function MessageBubble({
  message,
  highlight,
  highlightRegex,
  targeted = false,
  onRegenerate,
}: {
  message: Message
  highlight?: string
  highlightRegex?: RegExp | null
  targeted?: boolean
  onRegenerate?: () => void
}) {
  const { t, locale } = useI18n()
  const isSystem = message.role === 'system'
  const isUser = message.role === 'user'
  const isAssistant = message.role === 'assistant'
  const meta = getRoleMeta(message.role, t)

  return (
    <article
      data-role={message.role}
      data-message-id={message.id}
      data-recall-target={targeted ? 'true' : undefined}
      className={`flex items-start gap-2.5 animate-in fade-in slide-in-from-bottom-1.5 duration-250 ${meta.justify}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 100px' }}
    >
      {isAssistant && (
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent-rim/40 bg-accent-soft text-accent shadow-xs"
          aria-hidden="true"
        >
          <SparkIcon className="h-3.5 w-3.5" />
        </span>
      )}
      <div
        className={`group relative min-w-0 px-3.5 py-2.5 transition-colors duration-150 ${meta.style} ${
          targeted ? 'ring-2 ring-accent-rim ring-offset-2 ring-offset-bg-surface' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 text-micro font-semibold">
          {isSystem && <AlertCircle className="h-3 w-3 shrink-0 text-danger" aria-hidden="true" />}
          <span className={meta.labelClass}>{meta.label}</span>
          {isUser && message.source === 'voice' && (
            <span
              className="text-info/80"
              role="img"
              title={t('shell.history.spokenTitle')}
              aria-label={t('shell.history.spokenTitle')}
            >
              <Mic className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
        </div>
        {isUser && (message.attachmentPreviews?.length ?? 0) > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {withPositionalKeys(message.attachmentPreviews ?? [], (attachment) => attachment.preview.slice(-24)).map(
              ({ key, item }, index) => (
                <img
                  key={key}
                  src={item.preview}
                  alt={t('shell.composer.imageAlt', { number: index + 1 })}
                  className="max-h-28 max-w-40 rounded-lg border border-info-rim/35 object-contain"
                />
              ),
            )}
          </div>
        )}
        <div
          className={`mt-1 whitespace-pre-wrap break-words text-caption leading-[1.55] [overflow-wrap:anywhere] ${meta.textClass}`}
        >
          {isUser && !message.content.trim() && !highlight ? (
            t('shell.history.imageAttached')
          ) : (
            <FencedText content={message.content} highlight={highlight} highlightRegex={highlightRegex} />
          )}
        </div>
        <SelfiePhotos addresses={message.photos} size="large" />
        {message.tools && message.tools.length > 0 && <ChatHistoryTools tools={message.tools} />}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span
            className="text-micro tabular-nums tracking-tight text-text-muted/80"
            title={new Date(message.timestamp).toLocaleString(locale)}
          >
            {new Date(message.timestamp).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
          </span>
          <div className="bubble-actions flex items-center gap-0.5 transition-opacity duration-150">
            {isAssistant && onRegenerate && (
              <RegenerateMessageBtn content={message.content} onRegenerate={onRegenerate} />
            )}
            {isAssistant && <ReportMessageBtn content={message.content} />}
            <CopyMessageBtn content={message.content} />
          </div>
        </div>
      </div>
    </article>
  )
})
