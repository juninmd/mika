import { BentoGrid, GlassSection } from '@mika/sdk-ui/settings'
import { NotebookTabs } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { configBool } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { errorKey } from './topic-note-draft'
import { TopicNoteForm } from './topic-note-form'
import { TopicNoteList } from './topic-note-list'
import { TopicNoteTester } from './topic-note-tester'
import { type TopicNote, topicNotesApi } from './topic-notes-api'

type Props = {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

export function TopicNotesPanel({ config }: Props) {
  const { t } = useI18n()
  const enabled = configBool(config, 'topic-notes.enabled', true)
  const [notes, setNotes] = useState<TopicNote[]>([])
  const [character, setCharacter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<TopicNote | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await topicNotesApi.list()
      setNotes(data.notes)
      setCharacter(data.character)
      setError(null)
    } catch (err) {
      setError(t(errorKey(err)))
    } finally {
      setLoading(false)
    }
  }, [t])

  // Mika writes notes down during a conversation: coming back to this window has to show them.
  useEffect(() => {
    const refresh = () => void load()
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [load])

  const changed = async () => {
    setEditing(null)
    await load()
  }

  return (
    <GlassSection
      title={t('settings.topicNotes.tab.label')}
      icon={NotebookTabs}
      description={t('settings.topicNotes.panel.description')}
    >
      <BentoGrid cols="auto">
        {!enabled && <Notice role="status" text={t('settings.topicNotes.panel.disabledNotice')} />}
        {error && <Notice role="alert" text={error} />}
        <TopicNoteTester notes={notes} />
        <TopicNoteForm
          editing={editing}
          character={character}
          onSaved={changed}
          onCancelEdit={() => setEditing(null)}
        />
        <TopicNoteList notes={notes} character={character} loading={loading} onChanged={changed} onEdit={setEditing} />
      </BentoGrid>
    </GlassSection>
  )
}

function Notice({ role, text }: { role: 'status' | 'alert'; text: string }) {
  return (
    <div
      role={role}
      className="col-span-full basis-full rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs leading-relaxed text-warn"
    >
      {text}
    </div>
  )
}
