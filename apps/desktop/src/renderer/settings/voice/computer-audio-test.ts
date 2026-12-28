import type { TranslationDict } from '@mika/sdk/i18n'

type Translate = (key: keyof TranslationDict, params?: Record<string, string | number>) => string

/** What the tool `computer_audio` answers (`voice/computer_audio/tool.rs`). */
export type ComputerAudioAnswer = {
  success: boolean
  error?: string
  errorCode?: string
  data?: { words?: string; wordsError?: string }
}

const REASONS: Record<string, keyof TranslationDict> = {
  opening: 'settings.voiceStt.computerAudio.test.opening',
  silence: 'settings.voiceStt.computerAudio.test.silence',
  paused: 'settings.voiceStt.computerAudio.test.paused',
  private_app: 'settings.voiceStt.computerAudio.test.privateApp',
}

/** The tool marks the words as text from outside, for the model; the owner reads only the words. */
const spoken = (words: string) => words.replace(/^\[[^\]]*\]:\s*/, '')

export function describeWhatWasHeard(answer: ComputerAudioAnswer, t: Translate): { ok: boolean; message: string } {
  const failed = (error = '') => ({ ok: false, message: t('settings.voiceStt.computerAudio.test.failed', { error }) })
  if (!answer.success) {
    const reason = REASONS[answer.errorCode ?? '']
    return reason ? { ok: answer.errorCode === 'silence', message: t(reason) } : failed(answer.error)
  }
  if (answer.data?.wordsError) return failed(answer.data.wordsError)
  if (!answer.data?.words) return { ok: true, message: t('settings.voiceStt.computerAudio.test.noWords') }
  return { ok: true, message: t('settings.voiceStt.computerAudio.test.words', { words: spoken(answer.data.words) }) }
}
