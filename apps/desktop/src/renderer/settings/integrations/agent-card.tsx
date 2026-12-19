import type { AcpAgent, AcpProbeResult } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { AuroraField, GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { Play, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import { AgentEnvEditor } from './agent-env-editor'
import { AgentPresetsEditor } from './agent-presets-editor'
import { AgentProbeResultView } from './agent-probe-result'
import { type AgentDraft, agentToDraft, draftToAgent } from './agents-config'

type Props = {
  agent: AcpAgent
  busy: boolean
  onSave: (agent: AcpAgent) => Promise<boolean>
  onRemove: () => void
}

export function AgentCard({ agent, busy, onSave, onRemove }: Props) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<AgentDraft>(() => agentToDraft(agent))
  const [probing, setProbing] = useState(false)
  const [probeResult, setProbeResult] = useState<AcpProbeResult | null>(null)
  const [probeError, setProbeError] = useState<string | null>(null)
  const patch = (next: Partial<AgentDraft>) => setDraft((current) => ({ ...current, ...next }))

  const test = async () => {
    setProbing(true)
    setProbeError(null)
    setProbeResult(null)
    try {
      const result = await getElectronApi().runtime.probeAcpAgent({ agentId: agent.id })
      setProbeResult(result)
    } catch (reason) {
      setProbeError(toErrorMessage(reason))
    } finally {
      setProbing(false)
    }
  }

  const save = async () => {
    if (await onSave(draftToAgent(draft, agent))) {
      setProbeResult(null)
      setProbeError(null)
    }
  }

  return (
    <GlassCard hover={false} data-testid={`agent-card-${agent.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h5 className="truncate text-sm font-bold text-text-main">{agent.name}</h5>
          <code className={`mt-1 inline-block max-w-full truncate ${MONO_CHIP}`}>
            {[agent.command, ...(agent.args ?? [])].join(' ')}
          </code>
        </div>
        {probeResult && (
          <StatusPill
            variant={probeResult.ok ? 'ok' : 'error'}
            dot
            label={t('settings.integrations.agents.probe.status')}
          />
        )}
        <button type="button" className={BTN.ghost} disabled={probing} onClick={() => void test()}>
          <Play size={13} aria-hidden="true" />
          {t(probing ? 'settings.integrations.agents.probe.testing' : 'settings.integrations.agents.probe.test')}
        </button>
        <button type="button" className={BTN.ghost} disabled={busy} onClick={() => void save()}>
          <Save size={13} aria-hidden="true" />
          {t('settings.integrations.save')}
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

      {probeError && (
        <p
          role="alert"
          className="mt-2 rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
        >
          {probeError}
        </p>
      )}
      {probeResult && <AgentProbeResultView result={probeResult} />}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <AuroraField
          label={t('settings.integrations.agents.name')}
          value={draft.name}
          disabled={busy}
          onChange={(name) => patch({ name })}
        />
        <AuroraField
          label={t('settings.integrations.agents.command')}
          value={draft.command}
          disabled={busy}
          onChange={(command) => patch({ command })}
        />
        <AuroraField
          label={t('settings.integrations.agents.args')}
          value={draft.args}
          disabled={busy}
          onChange={(args) => patch({ args })}
          placeholder="--flag"
        />
        <AuroraField
          label={t('settings.integrations.agents.timeout')}
          type="number"
          value={draft.timeoutSeconds}
          disabled={busy}
          onChange={(timeoutSeconds) => patch({ timeoutSeconds })}
          description={t('settings.integrations.agents.timeoutHint')}
        />
        <AuroraField
          label={t('settings.integrations.agents.defaultModel')}
          value={draft.defaultModel}
          disabled={busy}
          onChange={(defaultModel) => patch({ defaultModel })}
        />
        <AuroraField
          label={t('settings.integrations.agents.defaultMode')}
          value={draft.defaultMode}
          disabled={busy}
          onChange={(defaultMode) => patch({ defaultMode })}
        />
        <AuroraField
          label={t('settings.integrations.agents.defaultPreset')}
          value={draft.defaultPreset}
          disabled={busy}
          onChange={(defaultPreset) => patch({ defaultPreset })}
          placeholder={t('settings.integrations.agents.defaultPresetHint')}
        />
        <AuroraField
          label={t('settings.integrations.agents.envAllowlist')}
          value={draft.envAllowlist}
          disabled={busy}
          onChange={(envAllowlist) => patch({ envAllowlist })}
          description={t('settings.integrations.agents.envAllowlistHint')}
        />
      </div>

      <div className="mt-4">
        <AgentEnvEditor rows={draft.envRows} disabled={busy} onChange={(envRows) => patch({ envRows })} />
      </div>

      <div className="mt-4">
        <AgentPresetsEditor presets={draft.presets} disabled={busy} onChange={(presets) => patch({ presets })} />
      </div>
    </GlassCard>
  )
}
