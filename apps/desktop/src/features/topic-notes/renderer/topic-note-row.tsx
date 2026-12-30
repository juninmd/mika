import { ConfirmButton, GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { Pencil, Trash2 } from 'lucide-react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import type { TopicNote } from './topic-notes-api'

const EDIT =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1.5 text-caption text-text-muted transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'
const KEYS_SHOWN = 8

const shownKeys = (keys: string[]) =>
  keys.slice(0, KEYS_SHOWN).join(', ') + (keys.length > KEYS_SHOWN ? ` +${keys.length - KEYS_SHOWN}` : '')

export function TopicNoteRow(props: {
  note: TopicNote
  /** Of a character she is not right now. */
  asleep: boolean
  busy: boolean
  onToggle: (note: TopicNote, enabled: boolean) => void
  onEdit: (note: TopicNote) => void
  onRemove: (note: TopicNote) => void
}) {
  const { note, asleep, busy } = props
  const { t } = useI18n()
  return (
    <li className="rounded-xl border border-border-subtle bg-surface-raise/40 p-3" data-testid="topic-note-row">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-text-main">{note.title}</p>
          <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-caption text-text-subtle">{note.content}</p>
        </div>
        <div className="shrink-0">
          <GlassToggle
            hideLabel
            label={`${t('settings.topicNotes.toggleLabel')}: ${note.title}`}
            value={note.enabled}
            disabled={busy}
            onChange={(enabled) => props.onToggle(note, enabled)}
          />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <p className="text-caption font-medium text-text-muted">
          {note.always ? t('settings.topicNotes.always') : shownKeys(note.keys)}
        </p>
        {note.character && (
          <StatusPill
            variant={asleep ? 'inactive' : 'ok'}
            label={t(asleep ? 'settings.topicNotes.asleep' : 'settings.topicNotes.onlyFor', { name: note.character })}
          />
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={EDIT}
          disabled={busy}
          onClick={() => props.onEdit(note)}
          aria-label={`${t('settings.topicNotes.edit')}: ${note.title}`}
        >
          <Pencil size={11} aria-hidden="true" />
          {t('settings.topicNotes.edit')}
        </button>
        <ConfirmButton
          icon={Trash2}
          label={t('settings.topicNotes.remove')}
          ariaLabel={`${t('settings.topicNotes.remove')}: ${note.title}`}
          disabled={busy}
          onConfirm={() => props.onRemove(note)}
        />
      </div>
    </li>
  )
}
