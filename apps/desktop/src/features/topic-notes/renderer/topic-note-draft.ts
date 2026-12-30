import type { TranslationDict } from '@mika/sdk/i18n'
import type { TopicNote, TopicNoteInput } from './topic-notes-api'

/** The form: keywords are one line of text, separated by commas. */
export type NoteForm = {
  title: string
  keys: string
  alsoKeys: string
  content: string
  always: boolean
  character: string | null
}

export const EMPTY_FORM: NoteForm = { title: '', keys: '', alsoKeys: '', content: '', always: false, character: null }

export const formFromNote = (note: TopicNote): NoteForm => ({
  title: note.title,
  keys: joinKeys(note.keys),
  alsoKeys: joinKeys(note.alsoKeys),
  content: note.content,
  always: note.always,
  character: note.character,
})

export function noteFromForm(form: NoteForm, editing: TopicNote | null): TopicNoteInput {
  return {
    ...(editing ? { id: editing.id } : {}),
    title: form.title.trim(),
    keys: splitKeys(form.keys),
    alsoKeys: splitKeys(form.alsoKeys),
    content: form.content.trim(),
    always: form.always,
    enabled: editing?.enabled ?? true,
    character: form.character,
  }
}

/** A comma inside a `/pattern/` belongs to the pattern (`/fase \d{1,2}/`). */
export function splitKeys(text: string): string[] {
  const parts = text.match(/\s*\/(?:\\.|[^/\\])+\/[gimsuy]*\s*(?=,|\n|$)|[^,\n]+/g) ?? []
  return parts.map((key) => key.trim()).filter(Boolean)
}

const joinKeys = (keys: string[]) => keys.join(', ')

const ERROR_KEYS: Record<string, keyof TranslationDict> = {
  missing_title: 'settings.topicNotes.error.missingTitle',
  missing_content: 'settings.topicNotes.error.missingContent',
  missing_keys: 'settings.topicNotes.error.missingKeys',
  bad_key: 'settings.topicNotes.error.badKey',
  too_many: 'settings.topicNotes.error.tooMany',
  unreadable_file: 'settings.topicNotes.error.unreadable',
}

/** The backend answers with a code; the words are here. */
export function errorKey(error: unknown): keyof TranslationDict {
  const code = error instanceof Error ? error.message : ''
  return ERROR_KEYS[code] ?? 'settings.topicNotes.error.generic'
}

export function filterNotes(notes: TopicNote[], query: string): TopicNote[] {
  const wanted = plain(query)
  if (!wanted) return notes
  return notes.filter((note) =>
    plain([note.title, note.content, note.character ?? '', ...note.keys].join('\n')).includes(wanted),
  )
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
