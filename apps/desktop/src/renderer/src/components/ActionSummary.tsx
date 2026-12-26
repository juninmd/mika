import { useActionSummary } from '../hooks/useActionSummary'
import { useI18n } from '../hooks/useI18n'

/** What a yes will do, in plain words. AI-written, so the exact action always stays on screen below it. */
export function ActionSummary({ requestId }: { requestId: string }) {
  const { t } = useI18n()
  const summary = useActionSummary(requestId)
  const writing = summary === undefined
  return (
    <section
      data-testid="action-summary"
      aria-live="polite"
      aria-busy={writing}
      className="rounded-lg border border-accent-rim bg-accent-soft px-3 py-2"
    >
      <div className="flex items-baseline justify-between gap-2 text-caption">
        <h3 className="font-semibold text-accent">{t('shell.approval.summary')}</h3>
        {summary && <span className="shrink-0 text-text-muted">{t('shell.approval.summaryNote')}</span>}
      </div>
      <p className={`mt-1 break-words text-sm leading-snug ${summary ? 'text-text-main' : 'text-text-muted'}`}>
        {summary || t(writing ? 'shell.approval.summaryWriting' : 'shell.approval.summaryFailed')}
      </p>
    </section>
  )
}
