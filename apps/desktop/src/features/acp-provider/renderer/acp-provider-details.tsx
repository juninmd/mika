import { GlassSelect } from '@mika/sdk-ui/settings'
import { RefreshCw } from 'lucide-react'
import { ModelPickerField } from '../../../renderer/src/components/settings/ModelPickerField'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { useAcpAgents } from './use-acp-agents'

type AcpProviderDetailsProps = {
  agentId: string
  model: string
  onSave: (path: string, value: unknown) => Promise<void>
}

/** Qual agente responde e com que modelo; a lista e as capacidades vêm do próprio agente. */
export function AcpProviderDetails({ agentId, model, onSave }: AcpProviderDetailsProps) {
  const { t } = useI18n()
  const { agents, searching, error, search } = useAcpAgents()
  const chosen = agents.some((agent) => agent.id === agentId)

  // O modelo é do agente: o id de um não existe no outro.
  const pickAgent = async (next: string) => {
    if (next === agentId) return
    await onSave('llm.acpModel', '')
    await onSave('llm.acpAgentId', next)
  }

  return (
    <div className="space-y-4" data-testid="acp-provider-details">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <GlassSelect
            label={t('settings.llm.field.acpAgentId.label')}
            description={t('settings.llm.field.acpAgentId.helperText')}
            variant="dropdown"
            disabled={agents.length === 0}
            options={[
              ...(chosen ? [] : [{ value: '', label: t('settings.acpProvider.chooseAgent') }]),
              ...agents.map((agent) => ({ value: agent.id, label: agent.name })),
            ]}
            value={chosen ? agentId : ''}
            onChange={(value) => void pickAgent(value)}
          />
        </div>
        <button
          type="button"
          onClick={() => void search()}
          disabled={searching}
          className="mt-6 flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-3 text-caption font-semibold text-text-muted transition hover:border-border-strong hover:text-text-main disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <RefreshCw className={`h-3 w-3 ${searching ? 'animate-spin' : ''}`} aria-hidden="true" />
          {searching ? t('settings.acpProvider.searching') : t('settings.acpProvider.rescan')}
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      {!searching && !error && agents.length === 0 ? (
        <p role="status" className="text-caption text-warn">
          {t('settings.acpProvider.empty')}
        </p>
      ) : null}

      {chosen ? (
        <>
          <ModelPickerField
            key={agentId}
            label={t('settings.llm.field.acpModel.label')}
            description={`${t('settings.llm.field.acpModel.helperText')}${model ? '' : ` ${t('settings.acpProvider.defaultModelHint')}`}`}
            provider="acp"
            value={model}
            configPath="llm.acpModel"
            onSave={onSave}
            capability="tools"
          />
          <p className="text-caption text-text-muted">
            {t('settings.acpProvider.loginHint')} {t('settings.acpProvider.historyHint')}
          </p>
        </>
      ) : null}
    </div>
  )
}
