import { History } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useI18n } from '../hooks/useI18n'
import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'
import type { AppMessage } from './app/app-shell.types'

const PREVIOUS_COUNT = 2

/** The last messages before the reply on the bubble. */
export function usePreviousMessages(current: string): AppMessage[] {
  return useChatStore(
    useShallow((s) => {
      const list = s.messages.at(-1)?.content === current ? s.messages.slice(0, -1) : s.messages
      return list.slice(-PREVIOUS_COUNT)
    }),
  )
}

export function BubblePreviousMessages({ messages }: { messages: AppMessage[] }) {
  const { t } = useI18n()
  if (messages.length === 0) return null
  return (
    <div className="mb-2 flex flex-col gap-1 border-b border-border-subtle pb-2">
      {messages.map((m) => (
        <p key={m.id} className="truncate text-caption leading-snug text-text-muted">
          <span className="font-semibold text-text-subtle">
            {m.role === 'user' ? t('shell.bubble.you') : t('shell.bubble.mika')}:
          </span>{' '}
          {m.content}
        </p>
      ))}
      <button
        type="button"
        onClick={() => useUIStore.getState().toggleOverlay('history')}
        className="flex items-center gap-1 self-start rounded-md px-1 py-0.5 text-caption font-semibold text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <History aria-hidden="true" className="size-3" />
        {t('shell.bubble.openHistory')}
      </button>
    </div>
  )
}
