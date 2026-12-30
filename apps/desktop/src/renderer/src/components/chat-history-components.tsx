import { LazyList } from '@mika/sdk-ui/settings'
import { AlertCircle, Download, MessageSquare } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import type { AppAttachmentPreview } from './app/app-shell.types'
import { MessageBubble } from './ChatHistoryMessageBubble'
import { dayHeading } from './chat-history-day'
import { LiveTranscriptBubble } from './chat-history-live-transcript'
import { historyRowSpacing } from './chat-history-spacing'
import type { ChatHistoryMessage } from './chat-history-utils'
import { MessageIcon } from './Icons'

export { highlightText } from './ChatHistoryMessageBubble'

export type Message = ChatHistoryMessage

export function ActionBtn({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-text-muted transition-colors hover:bg-surface-raise hover:text-text-main active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </button>
  )
}

function DayHeading({ message, previous }: { message: Message; previous?: Message }) {
  const { locale } = useI18n()
  const heading = dayHeading(message, previous, locale)
  if (!heading) return null
  return (
    <h3 className="flex items-center gap-3 pb-2 text-micro font-semibold uppercase tracking-[0.12em] text-text-muted before:h-px before:flex-1 before:bg-border-subtle after:h-px after:flex-1 after:bg-border-subtle">
      <span>{heading}</span>
    </h3>
  )
}

function HistoryRow({
  message,
  previous,
  search,
  highlightRegex,
  targetMessageId,
  onEditResend,
  onRegenerate,
  canRegenerate,
  activeSessionId,
  onOpenSessionHit,
}: {
  message: Message
  previous?: Message
  search: string
  highlightRegex?: RegExp | null
  targetMessageId?: string
  onEditResend?: (messageId: string, text: string, previews?: AppAttachmentPreview[]) => Promise<boolean>
  onRegenerate?: (message: Message) => void
  canRegenerate?: boolean
  activeSessionId?: string
  onOpenSessionHit?: (message: Message) => void
}) {
  const { t } = useI18n()
  const crossSessionTitle =
    message.sessionId && message.sessionId !== activeSessionId ? message.sessionTitle : undefined
  return (
    <div className={historyRowSpacing(previous, message)}>
      <DayHeading message={message} previous={previous} />
      {crossSessionTitle && onOpenSessionHit && (
        <div className={`mb-1 flex ${message.role === 'user' ? 'justify-end pr-1' : 'justify-start pl-10'}`}>
          <button
            type="button"
            onClick={() => onOpenSessionHit(message)}
            title={t('shell.history.sessionBadge', { title: crossSessionTitle })}
            aria-label={t('shell.history.sessionBadge', { title: crossSessionTitle })}
            className="inline-flex max-w-[70%] items-center gap-1 rounded-full border border-accent-rim/30 bg-accent-soft/70 px-2 py-0.5 text-micro font-semibold text-accent transition-colors hover:border-accent-rim hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MessageSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{crossSessionTitle}</span>
          </button>
        </div>
      )}
      <MessageBubble
        message={message}
        highlight={search}
        highlightRegex={highlightRegex}
        targeted={message.id === targetMessageId}
        onEditResend={crossSessionTitle ? undefined : onEditResend}
        onRegenerate={crossSessionTitle ? undefined : onRegenerate}
        canRegenerate={!crossSessionTitle && (canRegenerate ?? false)}
      />
    </div>
  )
}

export function HistoryScrollContent({
  scrollRef,
  loading,
  fetchError,
  filtered,
  search,
  highlightRegex,
  targetMessageId,
  onRetry,
  onEditResend,
  onRegenerate,
  regenerateIds,
  activeSessionId,
  onOpenSessionHit,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>
  loading: boolean
  fetchError: string | null
  filtered: Message[]
  search: string
  highlightRegex?: RegExp | null
  targetMessageId?: string
  onRetry?: () => void
  onEditResend?: (messageId: string, text: string, previews?: AppAttachmentPreview[]) => Promise<boolean>
  onRegenerate?: (message: Message) => void
  regenerateIds?: ReadonlySet<string>
  activeSessionId?: string
  onOpenSessionHit?: (message: Message) => void
}) {
  const { t } = useI18n()

  useEffect(() => {
    if (!targetMessageId || loading || !filtered.some((message) => message.id === targetMessageId)) return
    const target = scrollRef.current?.querySelector<HTMLElement>('[data-recall-target="true"]')
    target?.scrollIntoView?.({ block: 'center' })
  }, [targetMessageId, loading, filtered, scrollRef])

  return (
    <div
      ref={scrollRef}
      role="log"
      aria-live="polite"
      aria-label={t('shell.history.messagesRegionLabel')}
      className="flex-1 overflow-y-auto px-4 py-4 scrollbar-thin scrollbar-thumb-surface-raise-strong scrollbar-track-transparent sm:px-5"
    >
      {loading ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-text-muted">
          <div
            className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"
            aria-hidden="true"
          />
          <span className="text-caption">{t('shell.history.loading')}</span>
        </div>
      ) : fetchError ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-danger">
          <AlertCircle className="h-8 w-8 text-danger" aria-hidden="true" />
          <span className="text-caption font-medium">{fetchError}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-1 rounded-lg border border-border-subtle bg-surface-raise px-3 py-1 text-micro text-text-main hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t('button.retry')}
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-text-muted">
          <MessageIcon className="h-8 w-8 text-text-muted/30" aria-hidden="true" />
          <span className="text-caption">
            {search.trim() ? t('shell.history.emptySearch') : t('shell.history.emptyHistory')}
          </span>
        </div>
      ) : (
        <LazyList
          className="flex flex-col"
          items={filtered}
          itemKey={(msg) => msg.id || `${msg.timestamp}-${msg.role}`}
          estimatedItemHeight={120}
          renderItem={(msg, index) => (
            <HistoryRow
              message={msg}
              previous={filtered[index - 1]}
              search={search}
              highlightRegex={highlightRegex}
              targetMessageId={targetMessageId}
              onEditResend={onEditResend}
              onRegenerate={onRegenerate}
              canRegenerate={regenerateIds?.has(msg.id) ?? false}
              activeSessionId={activeSessionId}
              onOpenSessionHit={onOpenSessionHit}
            />
          )}
        />
      )}
      {!loading && !search.trim() && <LiveTranscriptBubble />}
    </div>
  )
}

export function ChatHistoryExportMenu({
  onExportJSON,
  onExportMarkdown,
}: {
  onExportJSON: () => void
  onExportMarkdown: () => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false)
      e.stopPropagation()
    }
  }, [])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: this wrapper only catches the Escape key bubbling from its focusable button/menu descendants to close the dropdown — it is not itself an interactive control.
    <div className="relative" onKeyDown={handleKeyDown}>
      <ActionBtn title={t('shell.history.export')} onClick={() => setOpen((prev) => !prev)}>
        <Download className="h-4 w-4" aria-hidden="true" />
      </ActionBtn>
      {open && (
        <>
          <div className="fixed inset-0 z-40 cursor-default" aria-hidden="true" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label={t('shell.history.export')}
            className="absolute right-0 top-10 z-50 flex w-40 flex-col gap-1 rounded-xl border border-border-subtle bg-popover p-1.5 shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportJSON()
                setOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-micro font-semibold text-text-muted transition-colors hover:bg-surface-raise-strong hover:text-text-main active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t('shell.history.exportJson')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportMarkdown()
                setOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-micro font-semibold text-text-muted transition-colors hover:bg-surface-raise-strong hover:text-text-main active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t('shell.history.exportMd')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
