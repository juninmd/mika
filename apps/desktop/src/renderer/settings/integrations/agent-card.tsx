import type { AcpAgent, AcpDetectedAgent } from '@mika/sdk/contracts'
import { Collapsible, GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { ChevronDown, Play, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentParameters } from './agent-parameters'
import { AgentProbeResultView } from './agent-probe-result'
import { type AgentDraft, agentToDraft, draftToAgent, formatArgs } from './agents-config'
import { useAgentProbe } from './use-agent-probe'

type Props = {
  agent: AcpAgent
  detected: AcpDetectedAgent | undefined
  busy: boolean
  onSave: (agent: AcpAgent) => Promise<boolean>
  onRemove: () => void
}

/** Rascunho que se refaz quando o agente gravado muda (salvar ou nova detecção). */
function useAgentDraft(agent: AcpAgent) {
  const saved = JSON.stringify(agent)
  const [synced, setSynced] = useState(saved)
  const [draft, setDraft] = useState<AgentDraft>(() => agentToDraft(agent))
  if (saved !== synced) {
    setSynced(saved)
    setDraft(agentToDraft(agent))
  }
  const edited = draftToAgent(draft, agent)
  const dirty = JSON.stringify(edited) !== JSON.stringify(draftToAgent(agentToDraft(agent), agent))
  const patch = (next: Partial<AgentDraft>) => setDraft((current) => ({ ...current, ...next }))
  return { draft, edited, dirty, patch }
}

export function AgentCard({ agent, detected, busy, onSave, onRemove }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const regionId = useId()
  const { draft, edited, dirty, patch } = useAgentDraft(agent)
  const { probing, result, error, choices, test, clear } = useAgentProbe(agent.id)

  const save = async () => {
    if (await onSave(edited)) clear()
  }

  const detectedArgs = formatArgs(detected?.args)
  const canRestore =
    detected && detected.via !== 'missing-node' && (draft.command !== detected.command || draft.args !== detectedArgs)

  return (
    <GlassCard hover={false} data-testid={`agent-card-${agent.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <HarnessIcon id={agent.id} name={agent.name} size={20} className="text-text-main" />
        <div className="min-w-0 flex-1">
          <h5 className="truncate text-sm font-bold text-text-main">{agent.name}</h5>
          <code className={`mt-1 inline-block max-w-full truncate ${MONO_CHIP}`}>
            {[agent.command, ...(agent.args ?? [])].join(' ')}
          </code>
        </div>
        {detected && !result && (
          <StatusPill variant="ok" dot label={t('settings.integrations.agents.detect.badge')} title={detected.path} />
        )}
        {result && (
          <StatusPill variant={result.ok ? 'ok' : 'error'} dot label={t('settings.integrations.agents.probe.status')} />
        )}
        <button type="button" className={BTN.ghost} disabled={probing} onClick={() => void test(dirty ? edited : null)}>
          <Play size={13} aria-hidden="true" />
          {t(probing ? 'settings.integrations.agents.probe.testing' : 'settings.integrations.agents.probe.test')}
        </button>
        <button
          type="button"
          className={BTN.ghost}
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((current) => !current)}
        >
          {t('settings.integrations.agents.customize')}
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          className={BTN.icon}
          disabled={busy}
          aria-label={t('settings.integrations.agents.remove')}
          onClick={onRemove}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>

      {probing && draft.command.trim() === 'npx' && (
        <p role="status" className="mt-2 text-caption text-text-muted">
          {t('settings.integrations.agents.probe.installing')}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-2 rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
        >
          {error}
        </p>
      )}
      {result && <AgentProbeResultView result={result} />}

      <Collapsible open={open} id={regionId}>
        <div className="pt-3">
          <AgentParameters draft={draft} models={choices.models} modes={choices.modes} busy={busy} patch={patch} />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {canRestore && (
              <button
                type="button"
                className={BTN.ghost}
                disabled={busy}
                onClick={() => patch({ command: detected.command, args: detectedArgs })}
              >
                <RotateCcw size={13} aria-hidden="true" />
                {t('settings.integrations.agents.detect.restore')}
              </button>
            )}
            <button type="button" className={BTN.primary} disabled={busy || !dirty} onClick={() => void save()}>
              <Save size={13} aria-hidden="true" />
              {t('settings.integrations.save')}
            </button>
          </div>
        </div>
      </Collapsible>
    </GlassCard>
  )
}
