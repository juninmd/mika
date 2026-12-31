import type { TranslationDict } from '@mika/sdk/i18n'
import { callPluginRpc, unwrapRpcData } from '../../../renderer/src/lib/plugin-rpc'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

export type ChronicleChoice = {
  id: string
  text: string
}

export type ChronicleChapter = {
  id: string
  title: string
  scene: string
  choices: ChronicleChoice[]
  sourceSessionId: string
  sourceTitle: string
  parentId: string | null
  chosenChoiceId: string | null
  chosenText: string | null
  createdAt: number
}

export type ChroniclesList = {
  chapters: ChronicleChapter[]
  character: string
}

const call = async <T>(method: string, args?: unknown): Promise<T> =>
  unwrapRpcData<T>(await callPluginRpc(getElectronApi(), 'mika.chronicles', method, args))

export const chroniclesApi = {
  list: () => call<ChroniclesList>('chronicles_list'),
  create: (sessionId: string) =>
    call<{ chapter: ChronicleChapter }>('chronicles_create', { sessionId }).then((data) => data.chapter),
  choose: (chapterId: string, choice: number) =>
    call<{ chapter: ChronicleChapter }>('chronicles_choose', { chapterId, choice }).then((data) => data.chapter),
  speak: (chapterId: string) => call<{ spoken: boolean }>('chronicles_speak', { chapterId }),
}

const ERROR_KEYS: Record<string, keyof TranslationDict> = {
  disabled: 'settings.chronicles.error.disabled',
  memory_disabled: 'settings.chronicles.error.memoryDisabled',
  passenger_mode: 'settings.chronicles.error.passenger',
  missing_session: 'settings.chronicles.error.missingSession',
  empty_session: 'settings.chronicles.error.emptySession',
  llm_unavailable: 'settings.chronicles.error.llmUnavailable',
  invalid_output: 'settings.chronicles.error.invalidOutput',
  invalid_title: 'settings.chronicles.error.invalidOutput',
  invalid_scene: 'settings.chronicles.error.invalidOutput',
  invalid_choices: 'settings.chronicles.error.invalidOutput',
  unreadable_file: 'settings.chronicles.error.unreadable',
  not_found: 'settings.chronicles.error.notFound',
  invalid_choice: 'settings.chronicles.error.invalidChoice',
  already_chosen: 'settings.chronicles.error.alreadyChosen',
  tts_unavailable: 'settings.chronicles.error.ttsUnavailable',
}

/** The backend answers with a code; the words are here. */
export function chroniclesErrorKey(error: unknown): keyof TranslationDict {
  const code = error instanceof Error ? error.message : ''
  return ERROR_KEYS[code] ?? 'settings.chronicles.error.generic'
}
