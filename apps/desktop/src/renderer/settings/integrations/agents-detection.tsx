import type { AcpDetectedAgent, IntegrationsView } from '@mika/sdk/contracts'
import { GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { Plus, RefreshCw } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'

type Props = {
  view: IntegrationsView
  busy: boolean
  onDetect: () => void
  onAutoDetect: (enabled: boolean) => void
  onUse: (detected: AcpDetectedAgent) => void
}

/** O que há instalado no PC, a chave da configuração automática e o que ficou fora da lista. */
export function AgentsDetection({ view, busy, onDetect, onAutoDetect, onUse }: Props) {
  const { t } = useI18n()
  const detected = view.acpDetected ?? []
  const configured = new Set(view.acpAgents.map((agent) => agent.id))
  const pending = detected.filter((item) => !configured.has(item.agentId ?? item.id))
  const summary = detected.length
    ? t('settings.integrations.agents.detect.found', { names: detected.map((item) => item.name).join(', ') })
    : t('settings.integrations.agents.detect.none')

  return (
    <div className="mt-3 space-y-3" data-testid="agents-detection">
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-caption text-text-main">
          {summary}
        </p>
        <button type="button" className={BTN.ghost} disabled={busy} onClick={onDetect}>
          <RefreshCw size={13} aria-hidden="true" />
          {t('settings.integrations.agents.detect.again')}
        </button>
      </div>
      <GlassToggle
        label={t('settings.integrations.agents.detect.auto')}
        description={t('settings.integrations.agents.detect.autoHint')}
        value={view.acpAutoDetect ?? true}
        disabled={busy}
        onChange={onAutoDetect}
      />
      {pending.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-bg-deep/40 px-3 py-2"
        >
          <HarnessIcon id={item.id} name={item.name} size={16} className="text-text-main" />
          <div className="min-w-0 flex-1">
            <p className="text-caption font-semibold text-text-main">{item.name}</p>
            <p className="truncate text-caption text-text-muted" title={item.path}>
              {item.path}
            </p>
          </div>
          {item.via === 'missing-node' ? (
            <StatusPill variant="warn" label={t('settings.integrations.agents.detect.missingNode')} />
          ) : (
            <button type="button" className={BTN.ghost} disabled={busy} onClick={() => onUse(item)}>
              <Plus size={13} aria-hidden="true" />
              {t('settings.integrations.agents.detect.use')}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
