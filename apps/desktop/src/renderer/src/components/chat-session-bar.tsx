import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChatSessionSummary } from '../../../shared/electron-api-chat-types'
import { useI18n } from '../hooks/useI18n'

type ChatSessionBarProps = {
  sessions: ChatSessionSummary[]
  activeSessionId: string
  busy: boolean
  onSelect: (id: string) => void
  onCreate: () => void
  onRename: (id: string, title: string) => Promise<boolean>
  onDelete: (id: string) => void
}

const ICON_BTN =
  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-raise-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40'

function RenameRow({
  draft,
  busy,
  onDraft,
  onCommit,
  onCancel,
}: {
  draft: string
  busy: boolean
  onDraft: (value: string) => void
  onCommit: () => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        onCommit()
      }}
    >
      <input
        ref={inputRef}
        value={draft}
        maxLength={80}
        aria-label={t('shell.history.sessionTitlePlaceholder')}
        placeholder={t('shell.history.sessionTitlePlaceholder')}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onCancel()
          }
        }}
        className="min-w-0 flex-1 rounded-md border border-border-subtle bg-surface-raise/80 px-1.5 py-0.5 text-caption text-text-main placeholder:text-text-muted focus:border-accent-rim focus:outline-none"
      />
      <button
        type="submit"
        disabled={busy || draft.trim().length === 0}
        aria-label={t('shell.history.saveRename')}
        className={ICON_BTN}
      >
        <Check className="h-3 w-3" aria-hidden="true" />
      </button>
      <button type="button" aria-label={t('shell.history.cancelRename')} onClick={onCancel} className={ICON_BTN}>
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </form>
  )
}

function DeleteRow({ busy, onConfirm, onCancel }: { busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-1 pl-1">
      <span className="truncate text-micro text-danger">{t('shell.history.deleteSession')}?</span>
      <span className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="rounded-md bg-danger-soft px-1.5 py-0.5 text-micro font-semibold text-danger hover:bg-danger/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40"
        >
          {t('button.delete')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-1.5 py-0.5 text-micro text-text-muted hover:bg-surface-raise-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('button.cancel')}
        </button>
      </span>
    </div>
  )
}

function SessionActions({
  session,
  canDelete,
  onRename,
  onDelete,
}: {
  session: ChatSessionSummary
  canDelete: boolean
  onRename: () => void
  onDelete: () => void
}) {
  const { t } = useI18n()
  return (
    <>
      <button
        type="button"
        aria-label={`${t('shell.history.renameSession')} — ${session.title}`}
        onClick={onRename}
        className={ICON_BTN}
      >
        <Pencil className="h-3 w-3" aria-hidden="true" />
      </button>
      {canDelete && (
        <button
          type="button"
          aria-label={`${t('shell.history.deleteSession')} — ${session.title}`}
          onClick={onDelete}
          className={`${ICON_BTN} hover:bg-danger-soft hover:text-danger`}
        >
          <Trash2 className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </>
  )
}

type SessionRowProps = {
  session: ChatSessionSummary
  active: boolean
  renaming: boolean
  deleting: boolean
  canDelete: boolean
  busy: boolean
  draft: string
  onDraft: (value: string) => void
  onSelect: () => void
  onRenameStart: () => void
  onDeleteStart: () => void
  onRenameCommit: () => void
  onRenameCancel: () => void
  onDeleteConfirm: () => void
  onDeleteCancel: () => void
}

function SessionRow({
  session,
  active,
  renaming,
  deleting,
  canDelete,
  busy,
  draft,
  onDraft,
  onSelect,
  onRenameStart,
  onDeleteStart,
  onRenameCommit,
  onRenameCancel,
  onDeleteConfirm,
  onDeleteCancel,
}: SessionRowProps) {
  const { t } = useI18n()
  return (
    <li
      data-testid="chat-session-item"
      data-session-id={session.id}
      data-active={active ? 'true' : 'false'}
      className={`flex min-h-7 items-center gap-1 rounded-lg px-1.5 ${
        active ? 'border border-accent-rim/35 bg-accent-soft/60' : 'border border-transparent hover:bg-surface-raise/60'
      }`}
    >
      {renaming ? (
        <RenameRow draft={draft} busy={busy} onDraft={onDraft} onCommit={onRenameCommit} onCancel={onRenameCancel} />
      ) : deleting ? (
        <DeleteRow busy={busy} onConfirm={onDeleteConfirm} onCancel={onDeleteCancel} />
      ) : (
        <>
          <button
            type="button"
            aria-label={session.title}
            aria-current={active ? 'true' : undefined}
            onClick={onSelect}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <span className={`truncate text-caption ${active ? 'font-semibold text-text-main' : 'text-text-muted'}`}>
              {session.title}
            </span>
            {active && (
              <span className="shrink-0 rounded border border-accent-rim/35 bg-accent-soft px-1 py-px text-micro font-semibold uppercase tracking-[0.08em] text-accent">
                {t('shell.history.activeSession')}
              </span>
            )}
          </button>
          <span className="shrink-0 text-micro tabular-nums text-text-muted" aria-hidden="true">
            {session.messageCount}
          </span>
          <SessionActions session={session} canDelete={canDelete} onRename={onRenameStart} onDelete={onDeleteStart} />
        </>
      )}
    </li>
  )
}

/** Conversation switcher above history search: list, "Nova conversa", inline rename and confirm delete. */
export function ChatSessionBar({
  sessions,
  activeSessionId,
  busy,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: ChatSessionBarProps) {
  const { t } = useI18n()
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const startRename = (session: ChatSessionSummary) => {
    setDeletingId(null)
    setRenamingId(session.id)
    setDraft(session.title)
  }

  const commitRename = async (id: string) => {
    const title = draft.trim()
    if (!title) return
    if (await onRename(id, title)) setRenamingId(null)
  }

  return (
    <section aria-label={t('shell.history.sessionsLabel')} className="border-b border-border-subtle px-4 pb-3 pt-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-micro font-semibold uppercase tracking-[0.12em] text-text-muted">
          {t('shell.history.sessionsLabel')}
        </h3>
        <button
          type="button"
          data-testid="chat-session-new"
          disabled={busy}
          onClick={onCreate}
          className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-raise/60 px-2 py-1 text-micro font-medium text-text-main transition-colors hover:border-accent-rim/50 hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          {t('shell.history.newSession')}
        </button>
      </div>

      <ul
        aria-label={t('shell.history.sessionsLabel')}
        className="max-h-36 space-y-0.5 overflow-y-auto pr-0.5 scrollbar-thin"
      >
        {sessions.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            active={session.id === activeSessionId}
            renaming={renamingId === session.id}
            deleting={deletingId === session.id}
            canDelete={sessions.length > 1}
            busy={busy}
            draft={draft}
            onDraft={setDraft}
            onSelect={() => onSelect(session.id)}
            onRenameStart={() => startRename(session)}
            onDeleteStart={() => {
              setRenamingId(null)
              setDeletingId(session.id)
            }}
            onRenameCommit={() => void commitRename(session.id)}
            onRenameCancel={() => setRenamingId(null)}
            onDeleteConfirm={() => {
              setDeletingId(null)
              onDelete(session.id)
            }}
            onDeleteCancel={() => setDeletingId(null)}
          />
        ))}
      </ul>
    </section>
  )
}
