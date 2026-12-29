import { useI18n } from '../hooks/useI18n'

type LongerAnswersProps = {
  suggestAlways?: boolean
  canDenyAlways?: boolean
  onApprove: (scope: 'session' | 'always') => void
  onDeny: (always: true) => void
}

const LINK_CLASS =
  'rounded text-caption text-text-muted font-medium underline underline-offset-2 transition-colors duration-200 hover:text-text-main focus:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** The answers that last longer than this one call: one line, so the explanation above keeps the room. */
export function LongerAnswers({ suggestAlways, canDenyAlways, onApprove, onDeny }: LongerAnswersProps) {
  const { t } = useI18n()
  return (
    <>
      {suggestAlways && (
        <div
          data-testid="approval-suggest-always"
          className="mm-rise mt-2 flex items-center gap-3 rounded-lg border border-accent-rim bg-accent-soft px-3 py-2"
        >
          <p className="flex-1 text-caption text-text-main">{t('shell.approval.suggestAlways')}</p>
          <button
            type="button"
            onClick={() => onApprove('always')}
            className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-caption font-semibold text-bg-surface transition-[filter,scale] duration-150 hover:brightness-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t('shell.approval.always')}
          </button>
        </div>
      )}
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
        <button type="button" onClick={() => onApprove('session')} className={LINK_CLASS}>
          {t('shell.approval.session')}
        </button>
        {!suggestAlways && (
          <button
            type="button"
            onClick={() => onApprove('always')}
            className={LINK_CLASS}
            title={t('shell.approval.alwaysHint')}
          >
            {t('shell.approval.always')}
          </button>
        )}
        {canDenyAlways && (
          <button type="button" onClick={() => onDeny(true)} className={LINK_CLASS}>
            {t('shell.approval.denyAlways')}
          </button>
        )}
      </div>
    </>
  )
}
