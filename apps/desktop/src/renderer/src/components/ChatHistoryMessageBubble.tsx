import { toDisplayError, useCopyToClipboard } from '@mika/sdk-ui'
import { AlertCircle, Check, Copy, Flag, Mic, Pencil, RefreshCw } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { highlightText } from '../lib/highlight-text'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useUIStore } from '../store/useUIStore'
import { SentAttachments } from './app/AttachedFiles'
import type { AppAttachmentPreview } from './app/app-shell.types'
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
  const label = withMessageSnippet(t('shell.history.regenerate'), content)

  return (
    <button type="button" onClick={onRegenerate} className={ACTION_BTN_CLASS} title={label} aria-label={label}>
      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
}

function EditResendBtn({ content, onEdit }: { content: string; onEdit: () => void }) {
  const { t } = useI18n()
  const label = withMessageSnippet(t('shell.history.editResend'), content)

  return (
    <button type="button" onClick={onEdit} className={ACTION_BTN_CLASS} title={label} aria-label={label}>
      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
}

function EditMessageForm({
  message,
  onEditResend,
  onCancel,
}: {
  message: Message
  onEditResend: (messageId: string, text: string, previews?: AppAttachmentPreview[]) => Promise<boolean>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(message.content)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
    const end = inputRef.current?.value.length ?? 0
    inputRef.current?.setSelectionRange(end, end)
  }, [])

  const submit = useCallback(async () => {
    const text = draft.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      if (await onEditResend(message.id, text, message.attachmentPreviews)) onCancel()
    } finally {
      setBusy(false)
    }
  }, [busy, draft, message.attachmentPreviews, message.id, onCancel, onEditResend])

  return (
    <form
      className="mt-1 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <textarea
        ref={inputRef}
        value={draft}
        rows={Math.min(6, Math.max(2, draft.split('\n').length))}
        maxLength={20000}
        disabled={busy}
        aria-label={t('shell.history.editResend')}
        placeholder={t('shell.history.editResendPlaceholder')}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            if (!busy) onCancel()
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            void submit()
          }
        }}
        className="min-h-[60px] w-full resize-y rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-caption text-text-main placeholder:text-text-muted focus:border-accent-rim focus:outline-none disabled:opacity-60"
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-md px-2 py-1 text-micro font-semibold text-text-muted hover:bg-surface-raise-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          {t('button.cancel')}
        </button>
        <button
          type="submit"
          disabled={busy || draft.trim().length === 0}
          className="rounded-md bg-accent px-2.5 py-1 text-micro font-semibold text-bg-surface hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          {t('shell.history.editResendSend')}
        </button>
      </div>
    </form>
  )
}

function MessageActions({
  message,
  isAssistant,
  isUser,
  showEdit,
  canRegenerate,
  onEdit,
  onRegenerate,
}: {
  message: Message
  isAssistant: boolean
  isUser: boolean
  showEdit: boolean
  canRegenerate: boolean
  onEdit: () => void
  onRegenerate?: (message: Message) => void
}) {
  return (
    <div className="bubble-actions flex items-center gap-0.5 transition-opacity duration-150">
      {isAssistant && onRegenerate && canRegenerate && (
        <RegenerateMessageBtn content={message.content} onRegenerate={() => onRegenerate(message)} />
      )}
      {isUser && showEdit && <EditResendBtn content={message.content} onEdit={onEdit} />}
      {isAssistant && <ReportMessageBtn content={message.content} />}
      <CopyMessageBtn content={message.content} />
    </div>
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
  onEditResend,
  onRegenerate,
  canRegenerate = true,
}: {
  message: Message
  highlight?: string
  highlightRegex?: RegExp | null
  targeted?: boolean
  onEditResend?: (messageId: string, text: string, previews?: AppAttachmentPreview[]) => Promise<boolean>
  onRegenerate?: (message: Message) => void
  canRegenerate?: boolean
}) {
  const { t, locale } = useI18n()
  const [editing, setEditing] = useState(false)
  const isSystem = message.role === 'system'
  const isUser = message.role === 'user'
  const isAssistant = message.role === 'assistant'
  const meta = getRoleMeta(message.role, t)
  const startEdit = useCallback(() => setEditing(true), [])
  const cancelEdit = useCallback(() => setEditing(false), [])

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
        {isUser && <SentAttachments files={message.attachmentPreviews ?? []} />}
        {editing && isUser && onEditResend ? (
          <EditMessageForm message={message} onEditResend={onEditResend} onCancel={cancelEdit} />
        ) : (
          <>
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
              <MessageActions
                message={message}
                isAssistant={isAssistant}
                isUser={isUser}
                showEdit={Boolean(onEditResend)}
                canRegenerate={canRegenerate}
                onEdit={startEdit}
                onRegenerate={onRegenerate}
              />
            </div>
          </>
        )}
      </div>
    </article>
  )
})
