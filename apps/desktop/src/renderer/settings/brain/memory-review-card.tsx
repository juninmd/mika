import { GlassCard, SectionLabel } from '@mika/sdk-ui/settings'
import { CalendarCheck } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import { FactRow } from './memory-facts-card'
import type { LearnedFact } from './memory-types'

/** Weekly review: what Mika learned in the last 7 days, to fix, delete or accept in one go. */
export function MemoryReviewCard({
  facts,
  replaced,
  onDelete,
  onUpdate,
  onAccept,
  writeBlocked,
}: {
  facts: LearnedFact[]
  replaced: Map<string, LearnedFact[]>
  onDelete: (id: string) => void
  onUpdate: (id: string, text: string) => Promise<boolean>
  onAccept: () => void
  writeBlocked: boolean
}) {
  const { t } = useI18n()
  if (facts.length === 0) return null
  return (
    <GlassCard>
      <SectionLabel icon={CalendarCheck} count={facts.length}>
        {t('settings.memory.review.title')}
      </SectionLabel>
      <p className="text-caption text-text-muted">{t('settings.memory.review.description')}</p>
      <div className="mm-stagger mt-3 space-y-1.5" data-testid="memory-review">
        {facts.map((fact) => (
          <FactRow
            key={fact.id}
            fact={fact}
            replaced={replaced.get(fact.id)}
            onDelete={onDelete}
            onUpdate={onUpdate}
            writeBlocked={writeBlocked}
          />
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={onAccept}
          className="rounded-lg border border-accent-rim bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.memory.review.accept')}
        </button>
      </div>
    </GlassCard>
  )
}
