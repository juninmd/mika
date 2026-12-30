import { AuroraField, EmptyState, GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { NotebookTabs } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import { errorKey, filterNotes } from './topic-note-draft'
import { TopicNoteRow } from './topic-note-row'
import { type TopicNote, topicNotesApi } from './topic-notes-api'

type Props = {
  notes: TopicNote[]
  character: string
  loading: boolean
  onChanged: () => Promise<void>
  onEdit: (note: TopicNote) => void
}

/** A search is worth its space only when the list no longer fits a glance. */
const SEARCH_FROM = 6

export function TopicNoteList({ notes, character, loading, onChanged, onEdit }: Props) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const shown = filterNotes(notes, query)

  const run = async (note: TopicNote, work: () => Promise<unknown>) => {
    setBusyId(note.id)
    try {
      await work()
      await onChanged()
    } catch (err) {
      useUIStore.getState().addNotification('error', t(errorKey(err)))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <GlassCard data-testid="topic-note-list">
      <SectionHeader
        title={t('settings.topicNotes.list.title')}
        badge={loading ? undefined : String(notes.length)}
        className="mb-4"
      />
      {notes.length >= SEARCH_FROM && (
        <div className="mb-3">
          <AuroraField label={t('settings.topicNotes.list.search')} value={query} onChange={setQuery} />
        </div>
      )}
      {!loading && shown.length === 0 && (
        <EmptyState
          icon={NotebookTabs}
          title={t(notes.length === 0 ? 'settings.topicNotes.list.empty' : 'settings.topicNotes.list.noMatch')}
          hint={notes.length === 0 ? t('settings.topicNotes.list.emptyHint') : undefined}
        />
      )}
      <ul className="max-h-[640px] space-y-2.5 overflow-y-auto pr-1">
        {shown.map((note) => (
          <TopicNoteRow
            key={note.id}
            note={note}
            asleep={note.character !== null && note.character.toLowerCase() !== character.toLowerCase()}
            busy={busyId === note.id}
            onToggle={(target, enabled) => void run(target, () => topicNotesApi.save({ ...target, enabled }))}
            onEdit={onEdit}
            onRemove={(target) => void run(target, () => topicNotesApi.remove(target.id))}
          />
        ))}
      </ul>
    </GlassCard>
  )
}
