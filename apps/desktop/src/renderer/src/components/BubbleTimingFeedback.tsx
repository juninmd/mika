import { toDisplayError } from '@mika/sdk-ui'
import { BellOff, Check, ThumbsUp } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { saveTimingFeedback, type TimingFeedback, type Topic } from '../lib/topic-timing'
import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'

const CHOICES = [
  { feedback: 'later', icon: BellOff, label: 'shell.bubble.timing.later' },
  { feedback: 'good', icon: ThumbsUp, label: 'shell.bubble.timing.good' },
] as const

/** On a line she started herself: one click tells her to bring this kind of topic up less, or more. */
export function BubbleTimingFeedback({ busy }: { busy: boolean }) {
  const topic = useChatStore((s) => s.bubbleTopic)
  return topic && !busy ? <TimingChoices topic={topic} /> : null
}

function TimingChoices({ topic }: { topic: Topic }) {
  const { t } = useI18n()
  const [state, setState] = useState<'ask' | 'saving' | 'saved'>('ask')
  const answer = (feedback: TimingFeedback) => {
    setState('saving')
    saveTimingFeedback(topic, feedback)
      .then(() => setState('saved'))
      .catch((error: unknown) => {
        setState('ask')
        useUIStore.getState().addNotification('error', toDisplayError(error, t('shell.bubble.timing.ask')))
      })
  }
  if (state === 'saved') {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-caption font-semibold text-ok">
        <Check aria-hidden="true" className="size-3" />
        {t('shell.bubble.timing.saved')}
      </p>
    )
  }
  return (
    <fieldset className="mt-2 flex flex-wrap gap-1.5" aria-label={t('shell.bubble.timing.ask')}>
      {CHOICES.map(({ feedback, icon: Icon, label }) => (
        <button
          key={feedback}
          type="button"
          disabled={state === 'saving'}
          onClick={() => answer(feedback)}
          className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-border-subtle bg-surface-raise px-2.5 py-1 text-caption font-semibold text-text-muted transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
        >
          <Icon aria-hidden="true" className="size-3" />
          {t(label)}
        </button>
      ))}
    </fieldset>
  )
}
