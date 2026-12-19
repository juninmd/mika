import type { AcpProbeResult } from '@mika/sdk/contracts'
import { StatusPill } from '@mika/sdk-ui/settings'
import { Check, X } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'

function names(items: Array<{ id: string; name?: string | null }> | undefined): string[] {
  return (items ?? []).map((item) => item.name?.trim() || item.id)
}

export function AgentProbeResultView({ result }: { result: AcpProbeResult }) {
  const { t } = useI18n()
  if (!result.ok) {
    return (
      <p
        role="alert"
        className="mt-2 rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
      >
        {result.error || t('settings.integrations.agents.probe.failed')}
      </p>
    )
  }
  const models = names(result.availableModels ?? result.models?.availableModels)
  const modes = names(result.availableModes ?? result.modes?.availableModes)
  const configOptions = (result.configOptions ?? []).map((option) => option.name?.trim() || option.id).filter(Boolean)
  const capabilityKeys = Object.keys(result.capabilities ?? {}).filter((key) => key !== 'promptCapabilities')
  return (
    <div
      data-testid="agent-probe-result"
      role="status"
      className="mt-2 space-y-2 rounded-lg border border-ok-rim bg-ok-soft/60 px-3 py-2 text-caption text-text-main"
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill variant="ok" dot label={t('settings.integrations.agents.probe.ok')} />
        <span className="font-semibold">{result.name || result.agentName || result.agentId}</span>
        {result.version && <span className="text-text-muted">v{result.version}</span>}
      </div>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <ProbeField
          label={t('settings.integrations.agents.probe.protocol')}
          value={String(result.protocolVersion ?? 1)}
        />
        <ProbeField label={t('settings.integrations.agents.probe.latency')} value={`${result.latencyMs ?? 0} ms`} />
        <ProbeBool label={t('settings.integrations.agents.probe.loadSession')} value={Boolean(result.loadSession)} />
        <ProbeBool
          label={t('settings.integrations.agents.probe.resumeSession')}
          value={Boolean(result.resumeSession)}
        />
        <ProbeList
          label={t('settings.integrations.agents.probe.models')}
          values={models}
          none={t('settings.integrations.agents.probe.none')}
        />
        <ProbeList
          label={t('settings.integrations.agents.probe.modes')}
          values={modes}
          none={t('settings.integrations.agents.probe.none')}
        />
        <ProbeList
          label={t('settings.integrations.agents.probe.configOptions')}
          values={configOptions}
          none={t('settings.integrations.agents.probe.none')}
        />
        {capabilityKeys.length > 0 && (
          <ProbeList
            label={t('settings.integrations.agents.probe.capabilities')}
            values={capabilityKeys}
            none={t('settings.integrations.agents.probe.none')}
          />
        )}
      </dl>
    </div>
  )
}

function ProbeField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="inline text-text-muted">{label}: </dt>
      <dd className="inline tabular-nums">{value}</dd>
    </div>
  )
}

function ProbeBool({ label, value }: { label: string; value: boolean }) {
  const { t } = useI18n()
  return (
    <div>
      <dt className="inline text-text-muted">{label}: </dt>
      <dd className="inline">
        {value ? (
          <Check size={12} className="inline text-ok" aria-label={t('settings.integrations.agents.probe.yes')} />
        ) : (
          <X size={12} className="inline text-text-muted" aria-label={t('settings.integrations.agents.probe.no')} />
        )}
      </dd>
    </div>
  )
}

function ProbeList({ label, values, none }: { label: string; values: string[]; none: string }) {
  return (
    <div>
      <dt className="inline text-text-muted">{label}: </dt>
      <dd className="inline">{values.length > 0 ? values.join(', ') : none}</dd>
    </div>
  )
}
