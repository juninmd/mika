import type { TranslationDict } from '@mika/sdk/i18n'
import type { NotificationKind } from '../store/useUIStore'

export const KIND_CONFIG: Record<NotificationKind, { text: string; label: keyof TranslationDict }> = {
  info: {
    text: 'text-primary',
    label: 'shell.toast.info',
  },
  success: {
    text: 'text-ok',
    label: 'shell.toast.success',
  },
  warning: {
    text: 'text-warn',
    label: 'shell.toast.warning',
  },
  error: {
    text: 'text-danger',
    label: 'shell.toast.error',
  },
}

const MIN_DURATION_S: Record<NotificationKind, number> = {
  info: 3,
  success: 2.5,
  warning: 4.5,
  error: 6,
}

const READING_CHARS_PER_S = 15

/** A long warning stays long enough to be read, not only as long as its kind. */
export function toastDurationS(kind: NotificationKind, message: string): number {
  return Math.max(MIN_DURATION_S[kind], message.length / READING_CHARS_PER_S)
}

export const PROGRESS_KEYFRAMES =
  '@keyframes toast-progress { from { transform: scaleX(1) } to { transform: scaleX(0) } }'
