import { AuroraField, GlassCard, GlassSelect, GlassToggle, SectionHeader } from '@mika/sdk-ui/settings'
import { Pencil, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import { EMPTY_FORM, errorKey, formFromNote, type NoteForm, noteFromForm } from './topic-note-draft'
import { type TopicNote, topicNotesApi } from './topic-notes-api'

type Props = {
  editing: TopicNote | null
  character: string
  onSaved: () => Promise<void>
  onCancelEdit: () => void
}

const SUBMIT =
  'mt-1 inline-flex items-center justify-center gap-2 self-start rounded-xl border border-accent-rim bg-accent-soft px-4 py-2.5 text-xs font-bold text-accent transition hover:bg-accent/20 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
const CANCEL =
  'inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2 py-1 text-caption font-semibold text-text-muted transition hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export function TopicNoteForm({ editing, character, onSaved, onCancelEdit }: Props) {
  const { t } = useI18n()
  const [form, setForm] = useState<NoteForm>(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<NoteForm>) => setForm((current) => ({ ...current, ...patch }))

  useEffect(() => {
    setForm(editing ? formFromNote(editing) : EMPTY_FORM)
    setError(null)
  }, [editing])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await topicNotesApi.save(noteFromForm(form, editing))
      setForm(EMPTY_FORM)
      useUIStore
        .getState()
        .addNotification('success', t(editing ? 'settings.topicNotes.saved' : 'settings.topicNotes.created'))
      await onSaved()
    } catch (err) {
      setError(t(errorKey(err)))
    } finally {
      setSaving(false)
    }
  }

  const busy = saving
  return (
    <GlassCard accent={Boolean(editing)} data-testid="topic-note-form">
      <SectionHeader
        title={t(editing ? 'settings.topicNotes.form.editTitle' : 'settings.topicNotes.form.createTitle')}
        className="mb-4"
        actions={
          editing && (
            <button type="button" className={CANCEL} onClick={onCancelEdit}>
              <X size={12} aria-hidden="true" />
              {t('settings.topicNotes.form.cancel')}
            </button>
          )
        }
      />
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        {error && (
          <div role="alert" className="rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs text-warn">
            {error}
          </div>
        )}
        <AuroraField
          label={t('settings.topicNotes.form.titleLabel')}
          value={form.title}
          onChange={(title) => set({ title })}
          placeholder={t('settings.topicNotes.form.titlePlaceholder')}
          disabled={busy}
        />
        <AuroraField
          label={t('settings.topicNotes.form.contentLabel')}
          type="textarea"
          rows={4}
          value={form.content}
          onChange={(content) => set({ content })}
          placeholder={t('settings.topicNotes.form.contentPlaceholder')}
          disabled={busy}
        />
        <GlassToggle
          label={t('settings.topicNotes.form.alwaysLabel')}
          description={t('settings.topicNotes.form.alwaysHint')}
          value={form.always}
          onChange={(always) => set({ always })}
          disabled={busy}
        />
        {!form.always && (
          <>
            <AuroraField
              label={t('settings.topicNotes.form.keysLabel')}
              description={t('settings.topicNotes.form.keysHint')}
              value={form.keys}
              onChange={(keys) => set({ keys })}
              placeholder={t('settings.topicNotes.form.keysPlaceholder')}
              disabled={busy}
            />
            <AuroraField
              label={t('settings.topicNotes.form.alsoKeysLabel')}
              description={t('settings.topicNotes.form.alsoKeysHint')}
              value={form.alsoKeys}
              onChange={(alsoKeys) => set({ alsoKeys })}
              disabled={busy}
            />
          </>
        )}
        <GlassSelect
          label={t('settings.topicNotes.form.characterLabel')}
          value={form.character ?? ''}
          onChange={(owner) => set({ character: owner || null })}
          options={characterOptions(form.character, character, t('settings.topicNotes.form.anyCharacter'))}
          disabled={busy}
        />
        <button type="submit" disabled={busy} className={SUBMIT}>
          {editing ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {t(editing ? 'settings.topicNotes.form.save' : 'settings.topicNotes.form.create')}
        </button>
      </form>
    </GlassCard>
  )
}

function characterOptions(owner: string | null, current: string, any: string) {
  const names = [...new Set([current, owner].filter((name): name is string => Boolean(name)))]
  return [{ label: any, value: '' }, ...names.map((name) => ({ label: name, value: name }))]
}
