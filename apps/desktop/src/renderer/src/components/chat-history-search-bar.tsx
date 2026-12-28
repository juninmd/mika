import type { RefObject } from 'react'
import { useI18n } from '../hooks/useI18n'
import { CloseIcon } from './Icons'

type HistorySearchBarProps = {
  inputRef: RefObject<HTMLInputElement | null>
  value: string
  resultCount: number
  onChange: (value: string) => void
}

export function HistorySearchBar({ inputRef, value, resultCount, onChange }: HistorySearchBarProps) {
  const { t } = useI18n()
  const filtering = value.trim().length > 0
  const countKey = resultCount === 0 ? 'shell.history.resultsCountZero' : 'shell.history.resultsCount'
  return (
    <div className="px-4 pb-3 pt-2">
      <div className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle bg-surface-raise/60 px-2.5 transition-colors hover:border-border-strong focus-within:border-accent-rim focus-within:bg-surface-raise">
        <svg
          className="size-3.5 shrink-0 text-text-muted"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('shell.history.search')}
          aria-label={t('shell.history.searchLabel')}
          className="min-w-0 flex-1 bg-transparent text-caption text-text-main placeholder:text-text-muted focus:outline-none"
        />
        {filtering && (
          <span role="status" aria-live="polite" className="shrink-0 text-micro tabular-nums text-text-muted">
            {t(countKey, { count: resultCount })}
          </span>
        )}
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('shell.history.clearSearch')}
            className="-mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-raise-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <CloseIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
