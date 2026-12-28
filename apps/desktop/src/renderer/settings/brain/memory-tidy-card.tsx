import { formatLocalDate, GlassCard, GlassToggle, SectionLabel } from '@mika/sdk-ui/settings'
import { Loader2, Sparkles, Undo2 } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import type { LearnedFact } from './memory-types'
import type { TidyResult } from './use-memory-console'

const BUTTON =
  'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1.5 text-caption text-text-muted transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50'

type Props = {
  facts: LearnedFact[]
  enabled: boolean
  /** Epoch ms of the last run; 0 is never. */
  lastAt: number
  busy: boolean
  /** What the last "tidy now" did. */
  result: TidyResult | null
  writeBlocked: boolean
  onToggle: (on: boolean) => void
  onRestore: (id: string) => void
  onTidy: () => void
}

function resultText({ left, tooFew }: TidyResult, t: ReturnType<typeof useI18n>['t']): string {
  if (tooFew) return t('settings.memory.tidy.result.tooFew')
  return left > 0 ? t('settings.memory.tidy.result.left', { count: left }) : t('settings.memory.tidy.result.nothing')
}

/** What the daily tidy took off the list, each with a way back. */
export function MemoryTidyCard({
  facts,
  enabled,
  lastAt,
  busy,
  result,
  writeBlocked,
  onToggle,
  onRestore,
  onTidy,
}: Props) {
  const { t, locale } = useI18n()
  return (
    <GlassCard>
      <SectionLabel icon={Sparkles} count={facts.length}>
        {t('settings.memory.tidy.title')}
      </SectionLabel>
      <p className="text-caption text-text-muted">{t('settings.memory.tidy.description')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <GlassToggle
          label={t('settings.memory.tidy.enabled')}
          value={enabled}
          disabled={writeBlocked}
          onChange={onToggle}
        />
        <button type="button" className={BUTTON} disabled={busy || writeBlocked} onClick={onTidy}>
          {busy ? (
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles size={12} aria-hidden="true" />
          )}
          {t(busy ? 'settings.memory.tidy.running' : 'settings.memory.tidy.now')}
        </button>
        <span className="text-caption text-text-subtle">
          {lastAt > 0
            ? t('settings.memory.tidy.last', { date: formatLocalDate(lastAt, locale) })
            : t('settings.memory.tidy.never')}
        </span>
        <span role="status" className="text-caption text-text-main">
          {result ? resultText(result, t) : ''}
        </span>
      </div>
      {facts.length > 0 && (
        <ul className="mm-stagger mt-3 max-h-72 space-y-1.5 overflow-y-auto" data-testid="memory-tidied">
          {facts.map((fact) => (
            <li
              key={fact.id}
              className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface-raise px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-caption leading-relaxed text-text-main">{fact.fact}</p>
                <p className="text-caption text-text-muted">
                  {t(`settings.memory.tidy.why.${fact.tidied?.why ?? 'outdated'}`)}
                </p>
              </div>
              <button
                type="button"
                className={BUTTON}
                onClick={() => onRestore(fact.id)}
                aria-label={t('settings.memory.tidy.restoreAria', { fact: fact.fact })}
              >
                <Undo2 size={12} aria-hidden="true" />
                {t('settings.memory.tidy.restore')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  )
}
