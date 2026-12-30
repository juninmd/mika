import { callPluginRpc, unwrapRpcData } from '../../../renderer/src/lib/plugin-rpc'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import type { CharacterCardNote } from '../../../shared/electron-api-types'

export type TopicNote = {
  id: string
  title: string
  keys: string[]
  alsoKeys: string[]
  content: string
  always: boolean
  enabled: boolean
  /** The character it belongs to; `null` holds for any. */
  character: string | null
  updatedAt: number
}

export type TopicNoteInput = Omit<TopicNote, 'id' | 'updatedAt'> & { id?: string }

const call = async <T>(method: string, args?: unknown): Promise<T> =>
  unwrapRpcData<T>(await callPluginRpc(getElectronApi(), 'mika.topic-notes', method, args))

export const topicNotesApi = {
  list: () => call<{ notes: TopicNote[]; character: string }>('topic_notes_list'),
  save: (note: TopicNoteInput) => call<TopicNote>('topic_notes_save', { note }),
  remove: (id: string) => call<null>('topic_notes_delete', { id }),
  /** Ids of the notes this sentence would bring to the conversation now, in order. */
  match: (text: string) => call<{ ids: string[] }>('topic_notes_match', { text }).then((d) => d.ids),
}

export const importCardNotes = (character: string, notes: CharacterCardNote[]) =>
  call<{ created: number; updated: number; skipped: number }>('topic_notes_import', { character, notes })
