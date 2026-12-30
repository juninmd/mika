import { AuroraField, GlassCard, SectionHeader, StatusPill } from '@mika/sdk-ui/settings'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { rendererLog } from '../../../renderer/src/lib/renderer-logger'
import { type TopicNote, topicNotesApi } from './topic-notes-api'

const TYPING_PAUSE_MS = 250

/** The same choice a real message goes through, without spending a turn of the model. */
export function TopicNoteTester({ notes }: { notes: TopicNote[] }) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [ids, setIds] = useState<string[] | null>(null)

  // `notes` is a dependency on purpose: an edit changes what the sentence brings.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (!text.trim()) return setIds(null)
    let stale = false
    const timer = window.setTimeout(() => {
      topicNotesApi
        .match(text)
        .then((found) => !stale && setIds(found))
        .catch((err: unknown) => rendererLog.warn('[TopicNotes] match failed', { err }))
    }, TYPING_PAUSE_MS)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [text, notes])

  const found = (ids ?? []).flatMap((id) => notes.find((note) => note.id === id) ?? [])
  return (
    <GlassCard span="full" hover={false} data-testid="topic-note-tester">
      <SectionHeader title={t('settings.topicNotes.tester.title')} className="mb-3" />
      <AuroraField
        label={t('settings.topicNotes.tester.label')}
        value={text}
        onChange={setText}
        placeholder={t('settings.topicNotes.tester.placeholder')}
      />
      <div role="status" className="mt-3 flex min-h-6 flex-wrap items-center gap-1.5 text-xs text-text-muted">
        {ids === null && t('settings.topicNotes.tester.hint')}
        {ids !== null && found.length === 0 && t('settings.topicNotes.tester.none')}
        {found.length > 0 && <span>{t('settings.topicNotes.tester.found')}</span>}
        {found.map((note) => (
          <StatusPill key={note.id} variant="ok" label={note.title} />
        ))}
      </div>
    </GlassCard>
  )
}
