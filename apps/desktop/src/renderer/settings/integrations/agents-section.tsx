import type { AcpAgent, IntegrationsView } from '@mika/sdk/contracts'
import { AuroraField, GlassCard } from '@mika/sdk-ui/settings'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import type { useIntegrations } from './use-integrations'

type Props = { view: IntegrationsView; run: ReturnType<typeof useIntegrations>['run']; busy: boolean }

/** `claude-code-acp --flag` → id `claude-code-acp`, comando e argumentos. */
export function agentFrom(name: string, commandLine: string): AcpAgent | null {
  const [command, ...args] = commandLine.trim().split(/\s+/).filter(Boolean)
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
  return (
    <GlassCard hover={false}>
      <h4 className="text-sm font-bold uppercase tracking-[0.12em] text-text-main">
        {t('settings.integrations.agents.title')}
      </h4>
      <p className="mt-1 text-caption text-text-muted">{t('settings.integrations.agents.description')}</p>
      <ul className="mt-3 space-y-2">
        {view.acpAgents.map((agent) => (
          <li key={agent.id} className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sm text-text-main">{agent.name}</span>
            <code className={`min-w-0 flex-1 truncate ${MONO_CHIP}`}>{[agent.command, ...agent.args].join(' ')}</code>
            <button
              type="button"
              className={BTN.icon}
              disabled={busy}
              aria-label={t('settings.integrations.agents.remove')}
              onClick={() => void save(view.acpAgents.filter((a) => a.id !== agent.id))}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <AuroraField
          label={t('settings.integrations.agents.name')}
          value={name}
          onChange={setName}
          placeholder="Claude Code"
        />
        <AuroraField
          label={t('settings.integrations.agents.command')}
          value={commandLine}
          onChange={setCommandLine}
          placeholder="claude-code-acp"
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
