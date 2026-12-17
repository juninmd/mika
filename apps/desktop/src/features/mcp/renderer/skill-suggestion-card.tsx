import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { Check, Lightbulb, X } from 'lucide-react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { BTN } from './mcp-ui'
import { useSkillSuggestion } from './use-skill-suggestion'

/** Proposta de skill nascida de uma correção do usuário. Nada vai para o disco sem o Salvar. */
export function SkillSuggestionCard({ onSaved }: { onSaved: () => void }) {
  const { t } = useI18n()
  const { suggestion, error, save, dismiss } = useSkillSuggestion(onSaved)
  if (!suggestion) return null
  return (
    <div className="mb-3" data-testid="skill-suggestion">
      <GlassCard hover={false}>
        <div className="flex flex-wrap items-center gap-2">
          <Lightbulb size={14} className="text-accent" aria-hidden="true" />
          <span className="font-bold text-sm text-text-main">{suggestion.name}</span>
          <StatusPill
            variant="accent"
            label={t(suggestion.update ? 'settings.skills.suggestion.update' : 'settings.skills.suggestion.new')}
          />
        </div>
        <p className="mt-1.5 text-caption text-text-muted">{t('settings.skills.suggestion.hint')}</p>
        <p className="mt-1.5 text-caption text-text-main">{suggestion.description}</p>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-surface-sunken p-3 text-caption text-text-muted">
          {suggestion.instructions}
        </pre>
        {error && (
          <p role="alert" className="mt-2 text-caption text-danger">
            {error}
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <button type="button" className={BTN.primary} onClick={() => void save()}>
            <Check size={13} aria-hidden="true" />
            {t('settings.skills.suggestion.save')}
          </button>
          <button type="button" className={BTN.ghost} onClick={() => void dismiss()}>
            <X size={13} aria-hidden="true" />
            {t('settings.skills.suggestion.dismiss')}
          </button>
        </div>
      </GlassCard>
    </div>
  )
}
