import { GlassSection } from '@mika/sdk-ui/settings'
import { Webhook } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentsSection } from './agents-section'
import { ApiSection } from './api-section'
import { BridgeSection } from './bridges-section'
import { useIntegrations } from './use-integrations'
import { WebhooksSection } from './webhooks-section'

/** Aba Integrações: API local, webhooks, pontes de chat e agentes de código. Tudo nasce desligado. */
export function IntegrationsPanel() {
  const { t } = useI18n()
  const { view, error, busy, run } = useIntegrations()
  return (
    <GlassSection
      title={t('settings.integrations.tab.label')}
      icon={Webhook}
      description={t('settings.integrations.tab.description')}
    >
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger"
        >
          {error}
        </p>
      )}
      {view && (
        <div className="space-y-4" data-testid="integrations-panel">
          <ApiSection view={view} run={run} busy={busy} />
          <WebhooksSection view={view} run={run} busy={busy} />
          <BridgeSection kind="telegram" view={view} run={run} busy={busy} />
          <BridgeSection kind="discord" view={view} run={run} busy={busy} />
          <AgentsSection view={view} run={run} busy={busy} />
        </div>
      )}
    </GlassSection>
  )
}
