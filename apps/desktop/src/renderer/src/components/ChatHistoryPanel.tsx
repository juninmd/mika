import { matchesSearch, searchPattern } from '@mika/sdk-ui'
import { ConfirmButton } from '@mika/sdk-ui/settings'
import { Trash2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { countBySpeaker } from '../hooks/shell-message-utils'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useI18n } from '../hooks/useI18n'
import { imagePreviewsOf } from '../lib/attachment-replay'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useUIStore } from '../store/useUIStore'
import type { AppAttachmentPreview } from './app/app-shell.types'
import { ActionBtn, ChatHistoryExportMenu, HistoryScrollContent, type Message } from './chat-history-components'
import {
  downloadBlob,
  FETCH_TIMEOUT_MS,
  historyToMarkdown,
  type StoredChatMessage,
  toHistoryMessages,
  withTimeout,
} from './chat-history-panel-utils'
import { HistorySearchBar } from './chat-history-search-bar'
import { ChatSessionBar } from './chat-session-bar'
import { CloseIcon } from './Icons'
import { useChatHistoryData } from './use-chat-history-data'
import { useHistoryAutoScroll, useHistoryEscape } from './use-chat-history-scroll'
import { useChatSessions } from './use-chat-sessions'
import { type HistorySearchScope, useCrossSessionSearch } from './use-cross-session-search'

type ChatHistoryPanelProps = {
  messages: Message[]
  onClose: () => void
  onClear: () => Promise<boolean>
  onCancelTurn?: () => Promise<void>
  onEditSend?: (text: string, previews?: AppAttachmentPreview[]) => void
  onSessionChanged?: (messages: StoredChatMessage[]) => void
}

export function ChatHistoryPanel({
  messages: sessionMessages,
  onClose,
  onClear,
  onCancelTurn,
  onEditSend,
  onSessionChanged,
}: ChatHistoryPanelProps) {
  const { t, locale } = useI18n()
  const historySearchSeed = useUIStore((s) => s.historySearchSeed)
  const clearHistorySearchSeed = useUIStore((s) => s.clearHistorySearchSeed)
  const [search, setSearch] = useState(historySearchSeed?.query ?? '')
  const [scope, setScope] = useState<HistorySearchScope>('this')
  const [targetMessageId, setTargetMessageId] = useState<string | undefined>(historySearchSeed?.messageId)
  const deferredSearch = useDeferredValue(search)
  const appliedSearchRef = useRef(historySearchSeed?.query ?? '')
  const searchRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const handleDialogTab = useFocusTrap(dialogRef)
  const { history, setHistory, loading, fetchError, fetchHistory } = useChatHistoryData(sessionMessages)
  const chatSessions = useChatSessions()

  const loadActiveSession = useCallback(async (): Promise<boolean> => {
    try {
      const result = await withTimeout(getElectronApi().runtime.getChatHistory(), FETCH_TIMEOUT_MS)
      const rows = result.messages || []
      setHistory(toHistoryMessages(rows))
      onSessionChanged?.(rows)
      setSearch('')
      setTargetMessageId(undefined)
      return true
    } catch (err) {
      rendererLog.error('[ChatHistory] session reload failed', { error: err })
      useUIStore.getState().addNotification('error', t('shell.history.sessionFailed'))
      return false
    }
  }, [onSessionChanged, setHistory, t])

  const switchSession = useCallback(
    async (id: string): Promise<boolean> => {
      if (id === chatSessions.activeSessionId) return true
      await onCancelTurn?.()
      const response = await chatSessions.run(() => getElectronApi().runtime.switchChatSession(id))
      if (!response) {
        useUIStore.getState().addNotification('error', t('shell.history.sessionFailed'))
        return false
      }
      await loadActiveSession()
      return true
    },
    [chatSessions, loadActiveSession, onCancelTurn, t],
  )

  const createSession = useCallback(async () => {
    await onCancelTurn?.()
    const response = await chatSessions.run(() =>
      getElectronApi().runtime.createChatSession(t('shell.history.newSession')),
    )
    if (!response) {
      useUIStore.getState().addNotification('error', t('shell.history.sessionFailed'))
      return
    }
    await loadActiveSession()
  }, [chatSessions, loadActiveSession, onCancelTurn, t])

  const renameSession = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      const response = await chatSessions.run(() => getElectronApi().runtime.renameChatSession(id, title))
      if (!response) {
        useUIStore.getState().addNotification('error', t('shell.history.sessionFailed'))
        return false
      }
      return true
    },
    [chatSessions, t],
  )

  const deleteSession = useCallback(
    async (id: string) => {
      const previousActive = chatSessions.activeSessionId
      await onCancelTurn?.()
      const response = await chatSessions.run(() => getElectronApi().runtime.deleteChatSession(id))
      if (!response) {
        useUIStore.getState().addNotification('error', t('shell.history.sessionFailed'))
        return
      }
      if (response.activeSessionId !== previousActive) await loadActiveSession()
    },
    [chatSessions, loadActiveSession, onCancelTurn, t],
  )

  const appliedSeedNonceRef = useRef<number | null>(null)
  useEffect(() => {
    if (!historySearchSeed || !chatSessions.ready) return
    if (appliedSeedNonceRef.current === historySearchSeed.nonce) return
    appliedSeedNonceRef.current = historySearchSeed.nonce
    const seed = historySearchSeed
    const applySeed = () => {
      appliedSearchRef.current = seed.query
      setScope('this')
      setSearch(seed.query)
      setTargetMessageId(seed.messageId)
      clearHistorySearchSeed()
    }
    if (seed.sessionId && seed.sessionId !== chatSessions.activeSessionId) {
      // Recall hit from another conversation: switch first so the seed applies to that history.
      void switchSession(seed.sessionId).then((ok) => {
        if (ok) {
          applySeed()
          return
        }
        appliedSearchRef.current = ''
        setSearch('')
        setTargetMessageId(undefined)
        clearHistorySearchSeed()
      })
      return
    }
    applySeed()
  }, [historySearchSeed, chatSessions.ready, chatSessions.activeSessionId, clearHistorySearchSeed, switchSession])

  const changeSearch = useCallback((value: string) => {
    setSearch(value)
    if (value !== appliedSearchRef.current) setTargetMessageId(undefined)
  }, [])

  useEffect(() => {
    searchRef.current?.focus()
  }, [])

  useHistoryAutoScroll(scrollRef, search, history.length)
  useHistoryEscape(search, setSearch, onClose)

  // Corta a conversa a partir da mensagem escolhida e reenvia o texto: o painel recarrega o que
  // sobrou do backend antes do novo turno, para a bolha antiga não voltar pelo merge ao vivo.
  const truncateAndResend = useCallback(
    async (messageId: string, text: string, previews?: AppAttachmentPreview[]): Promise<boolean> => {
      await onCancelTurn?.()
      try {
        const result = await withTimeout(getElectronApi().runtime.truncateChatFromMessage(messageId), FETCH_TIMEOUT_MS)
        if (result?.success !== true) throw new Error('truncate failed')
      } catch (err) {
        rendererLog.error('[ChatHistory] truncate failed', { error: err })
        useUIStore.getState().addNotification('error', t('shell.history.editFailed'))
        return false
      }
      const reloaded = await loadActiveSession()
      if (!reloaded) return false
      if (previews?.length) onEditSend?.(text, previews)
      else onEditSend?.(text)
      return true
    },
    [loadActiveSession, onCancelTurn, onEditSend, t],
  )

  const handleEditResend = useCallback(
    (messageId: string, text: string, previews?: AppAttachmentPreview[]) =>
      truncateAndResend(messageId, text, imagePreviewsOf(previews)),
    [truncateAndResend],
  )

  // A resposta pertence à mensagem que abriu o turno: fala acrescentada durante o turno (steering)
  // é outra linha `user` logo antes dela. Reenviar o grupo inteiro recria o mesmo pedido.
  const regenerateTargets = useMemo(() => {
    const targets = new Map<string, { messageId: string; text: string; previews: AppAttachmentPreview[] }>()
    let turnUsers: Message[] = []
    for (const message of history) {
      if (message.role === 'user') turnUsers.push(message)
      else if (message.role === 'assistant') {
        const first = turnUsers[0]
        if (first) {
          targets.set(message.id, {
            messageId: first.id,
            text: turnUsers.map((user) => user.content).join('\n'),
            previews: imagePreviewsOf(turnUsers.flatMap((user) => user.attachmentPreviews ?? [])),
          })
        }
        turnUsers = []
      } else {
        turnUsers = []
      }
    }
    return targets
  }, [history])

  const regenerateIds = useMemo(() => new Set(regenerateTargets.keys()), [regenerateTargets])

  const handleRegenerate = useCallback(
    (message: Message) => {
      const target = regenerateTargets.get(message.id)
      if (target) void truncateAndResend(target.messageId, target.text, target.previews)
    },
    [regenerateTargets, truncateAndResend],
  )

  const exportJSON = useCallback(() => {
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' })
    downloadBlob(blob, 'json')
  }, [history])

  const exportMarkdown = useCallback(() => {
    const md = historyToMarkdown(history, t, locale)
    const blob = new Blob([md], { type: 'text/markdown' })
    downloadBlob(blob, 'md')
  }, [history, t, locale])

  const crossSearch = useCrossSessionSearch(scope, deferredSearch)
  const filtered = useMemo(() => {
    if (!deferredSearch.trim()) return history
    const source = crossSearch.active ? crossSearch.messages : history
    return source.filter((m) => matchesSearch(deferredSearch, m.content))
  }, [history, crossSearch.active, crossSearch.messages, deferredSearch])

  // `highlightText` recebe a régua de recorte; sem ela o painel filtra mas nunca marca o trecho.
  const highlightRegex = useMemo(() => searchPattern(deferredSearch), [deferredSearch])

  const openSessionHit = useCallback(
    (message: Message) => {
      if (!message.sessionId) return
      useUIStore.getState().openHistoryAt(deferredSearch.trim(), message.id, message.sessionId)
    },
    [deferredSearch],
  )

  const displayLoading = crossSearch.active ? crossSearch.loading : loading
  const displayError = crossSearch.active ? crossSearch.error : fetchError
  const retryDisplayed = crossSearch.active
    ? crossSearch.retry
    : () => fetchHistory().catch((err: unknown) => rendererLog.error('[ChatHistory] fetch failed', { error: err }))

  const said = useMemo(() => countBySpeaker(history), [history])

  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-40 cursor-default border-0 bg-surface-raise/20 p-0 transition-opacity animate-in fade-in duration-300"
        style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        onClick={onClose}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        aria-label={t('shell.history.close')}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-history-title"
        className="fixed right-0 top-0 z-50 flex h-full w-[min(100cqw,420px)] flex-col rounded-l-[1.75rem] border-l border-border-subtle bg-bg-surface/90 text-text-main shadow-card backdrop-blur-xl transition-transform animate-in slide-in-from-right duration-300 ease-out sm:w-[min(92cqw,440px)] lg:w-[min(60cqw,480px)]"
        style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        onKeyDown={(e) => {
          // Swallowed here (React stops the native event at the root) so the shell's Escape binding does not
          // close the panel on the same press: with a search typed, Esc clears it first.
          if (e.key === 'Escape' && search) {
            e.stopPropagation()
            changeSearch('')
            return
          }
          handleDialogTab(e)
        }}
      >
        <div className="flex items-center gap-2 border-b border-border-subtle px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 rounded-md border border-accent-rim/35 bg-accent-soft px-2 py-0.5 text-micro font-semibold text-accent">
              {t('shell.history.badge')}
            </span>
            <h2 id="chat-history-title" className="truncate text-base font-semibold tracking-[-0.02em] text-text-main">
              {t('shell.history.title')}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {history.length > 0 && (
              <ChatHistoryExportMenu onExportJSON={exportJSON} onExportMarkdown={exportMarkdown} />
            )}
            {history.length > 0 && (
              <ConfirmButton
                label=""
                confirmLabel=""
                ariaLabel={t('shell.history.clearAria')}
                icon={Trash2}
                triggerClassName="h-8 min-h-8 w-8 rounded-lg border-0 bg-transparent p-0 text-text-muted hover:bg-danger-soft hover:text-danger focus-visible:bg-danger-soft focus-visible:text-danger"
                onConfirm={async () => {
                  // Uma única chamada ao backend, pela dona (`doClearHistory`): ela só limpa a store
                  // com `{ success: true }` e resolve `false` na recusa/erro. Limpar o painel local e
                  // anunciar sucesso antes disso dessincronizava painel × store × backend.
                  const cleared = await onClear().catch(() => false)
                  if (!cleared) {
                    useUIStore.getState().addNotification('error', t('shell.history.clearFailed'))
                    return
                  }
                  setHistory([])
                  setSearch('')
                  useUIStore.getState().addNotification('success', t('shell.history.cleared'))
                }}
              />
            )}
            <ActionBtn onClick={onClose} title={t('button.close')}>
              <CloseIcon className="h-4 w-4" aria-hidden="true" />
            </ActionBtn>
          </div>
        </div>

        {chatSessions.ready && chatSessions.sessions.length > 0 && (
          <ChatSessionBar
            sessions={chatSessions.sessions}
            activeSessionId={chatSessions.activeSessionId}
            busy={chatSessions.busy}
            onSelect={(id) => void switchSession(id)}
            onCreate={() => void createSession()}
            onRename={renameSession}
            onDelete={(id) => void deleteSession(id)}
          />
        )}

        <HistorySearchBar
          inputRef={searchRef}
          value={search}
          resultCount={filtered.length}
          onChange={changeSearch}
          scope={scope}
          onScopeChange={setScope}
        />

        <HistoryScrollContent
          scrollRef={scrollRef}
          loading={displayLoading}
          fetchError={displayError}
          filtered={filtered}
          search={deferredSearch}
          highlightRegex={highlightRegex}
          targetMessageId={targetMessageId}
          onRetry={retryDisplayed}
          onEditResend={handleEditResend}
          onRegenerate={handleRegenerate}
          regenerateIds={regenerateIds}
          activeSessionId={chatSessions.activeSessionId}
          onOpenSessionHit={openSessionHit}
        />

        <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-4 py-2">
          <div role="status" aria-live="polite" className="truncate text-micro text-text-muted">
            {t('shell.history.interactionsCount', { count: history.length })}
          </div>
          {history.length > 0 && (
            <div className="flex shrink-0 items-center gap-2.5 text-micro text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-info" aria-hidden="true" />
                {t('shell.history.roleUser')}:<span className="tabular-nums text-text-main/80">{said.user}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                {t('shell.history.roleMika')}:<span className="tabular-nums text-text-main/80">{said.mika}</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
