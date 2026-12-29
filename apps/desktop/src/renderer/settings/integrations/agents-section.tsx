import type { AcpAgent, IntegrationsView } from '@mika/sdk/contracts'
import { AuroraField, GlassCard, GlassSelect } from '@mika/sdk-ui/settings'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentCard } from './agent-card'
import { detectedToAgent, splitArgs } from './agents-config'
import { AgentsDetection } from './agents-detection'
import type { useIntegrations } from './use-integrations'

type Props = { view: IntegrationsView; run: ReturnType<typeof useIntegrations>['run']; busy: boolean }

/** Nome e linha de comando → id, comando e argumentos. */
export function agentFrom(name: string, commandLine: string): AcpAgent | null {
  const [command, ...args] = splitArgs(commandLine)
  const id = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  if (!command || !id) return null
  return { id, name: name.trim(), command, args }
}

export function AgentsSection({ view, run, busy }: Props) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [commandLine, setCommandLine] = useState('')
  const save = (agents: AcpAgent[]) => run({ action: 'save-agents', agents })

  const add = async () => {
    const agent = agentFrom(name, commandLine)
    if (!agent) return
    if (await save([...view.acpAgents.filter((a) => a.id !== agent.id), agent])) {
      setName('')
      setCommandLine('')
    }
  }

  const saveAgent = (updated: AcpAgent) =>
    save(view.acpAgents.map((agent) => (agent.id === updated.id ? updated : agent))).then(Boolean)

  const setAutoDetect = async (autoDetect: boolean) => {
    if ((await run({ action: 'save-acp-settings', autoDetect })) && autoDetect) await run({ action: 'detect-agents' })
  }

  const setDefaultAgent = (agentId: string) => void run({ action: 'save-acp-settings', defaultAgent: agentId || null })

  const defaultOptions = [
    { value: '', label: t('settings.integrations.agents.defaultAgentNone') },
    ...view.acpAgents.map((agent) => ({
      value: agent.id,
      label: agent.name,
      icon: <HarnessIcon id={agent.id} name={agent.name} />,
    })),
  ]

  return (
    <GlassCard hover={false} data-testid="integrations-agents">
      <h4 className="text-sm font-bold uppercase tracking-[0.12em] text-text-main">
        {t('settings.integrations.agents.title')}
      </h4>
      <p className="mt-1 text-caption text-text-muted">{t('settings.integrations.agents.description')}</p>

      <AgentsDetection
        view={view}
        busy={busy}
        onDetect={() => void run({ action: 'detect-agents' })}
        onAutoDetect={(enabled) => void setAutoDetect(enabled)}
        onUse={(item) => void save([...view.acpAgents, detectedToAgent(item)])}
      />

      <div className="mt-3">
        <GlassSelect
          label={t('settings.integrations.agents.defaultAgent')}
          description={t('settings.integrations.agents.defaultAgentHint')}
          options={defaultOptions}
          value={view.acpDefaultAgent ?? ''}
          onChange={setDefaultAgent}
          disabled={busy || view.acpAgents.length === 0}
          variant="dropdown"
        />
      </div>

      <div className="mm-stagger mt-4 space-y-3">
        {view.acpAgents.map((agent) => (
          <AgentCard
            key={agent.id}
            agent={agent}
            detected={view.acpDetected?.find((item) => (item.agentId ?? item.id) === agent.id)}
            busy={busy}
            onSave={saveAgent}
            onRemove={() => void save(view.acpAgents.filter((a) => a.id !== agent.id))}
          />
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <AuroraField label={t('settings.integrations.agents.name')} value={name} onChange={setName} />
        <AuroraField
          label={t('settings.integrations.agents.command')}
          value={commandLine}
          onChange={setCommandLine}
          placeholder="my-agent --acp"
        />
      </div>
      <button
        type="button"
        className={`${BTN.primary} mt-3`}
        disabled={busy || !agentFrom(name, commandLine)}
        onClick={() => void add()}
      >
        <Plus size={13} aria-hidden="true" />
        {t('settings.integrations.agents.add')}
      </button>
    </GlassCard>
  )
}
