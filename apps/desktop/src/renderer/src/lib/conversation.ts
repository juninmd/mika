import type { AppStatus } from '../components/app/app-shell.types'

/** Who has the floor, for her body: it is what decides the posture between one gesture and the next. */
export type ConversationPhase = 'idle' | 'listening' | 'thinking' | 'speaking'

/** How the sentence being said ends; `?` and `!` are the same in every language she speaks. */
export type SpeechTone = 'statement' | 'question' | 'exclamation'

interface Floor {
  appStatus: AppStatus
  /** Her voice is on. */
  speaking: boolean
  /** The face for "let me think": gone once the reply brings its own. */
  pondering: boolean
  /** The person is talking or writing to her. */
  addressed: boolean
}

export function conversationPhase({ appStatus, speaking, pondering, addressed }: Floor): ConversationPhase {
  if (speaking) return 'speaking'
  if (pondering && (appStatus === 'thinking' || appStatus === 'acting')) return 'thinking'
  return addressed ? 'listening' : 'idle'
}

const CLOSERS = /["'”’»)\]\s]+$/

export function speechTone(text: string | undefined): SpeechTone {
  const end = text?.replace(CLOSERS, '') ?? ''
  if (/[?？][!！]*$/.test(end)) return 'question'
  return /[!！]$/.test(end) ? 'exclamation' : 'statement'
}
