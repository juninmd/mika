import { EmptyState, GlassCard } from '@mika/sdk-ui/settings'
import { Bot } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { AcpPermissionGate } from '../../src/components/acp/AcpPermissionDialog'
import { useI18n } from '../../src/hooks/useI18n'
import { navigateSettingsTab } from '../../src/lib/settings-navigation'
import { AcpComposer } from './acp-composer'
import { AcpSessionHeader } from './acp-session-header'
import { AcpSessionList } from './acp-session-list'
import { AcpTimeline } from './acp-timeline'
import { useAcpScreen } from './use-acp-screen'

function ErrorBanner({ message }: { message: string | null | undefined }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger">
      {message}
    </p>
  )
}

function NoAgentsState() {
  const { t } = useI18n()
  return (
    <GlassCard hover={false}>
      <EmptyState
        size="block"
        icon={Bot}
        title={t('settings.acp.empty.noAgents.title')}
        hint={t('settings.acp.empty.noAgents.hint')}
        action={
          <button type="button" className={BTN.primary} onClick={() => navigateSettingsTab('integrations')}>
            {t('settings.acp.empty.openIntegrations')}
          </button>
        }
      />
    </GlassCard>
  )
}

function SessionWorkspace({ screen }: { screen: ReturnType<typeof useAcpScreen> }) {
  const { t } = useI18n()
  const active = screen.activeSession
  return (
    <div className="min-w-0 space-y-3">
      <AcpSessionHeader screen={screen} />
      <AcpPermissionGate sessionId={active?.id} variant="embedded" />
      {active ? (
        <GlassCard hover={false} className="flex min-h-[360px] flex-col overflow-hidden p-0">
          <AcpTimeline entries={screen.timeline} status={active.status} />
          <div className="border-t border-border-subtle p-3">
            <AcpComposer screen={screen} />
          </div>
        </GlassCard>
      ) : (
        <GlassCard hover={false} className="flex min-h-[220px] items-center justify-center p-6">
          <p className="text-center text-caption text-text-muted">{t('settings.acp.timeline.emptyCreate')}</p>
        </GlassCard>
      )}
    </div>
  )
}

export function AcpPanel() {
  const { t } = useI18n()
  const screen = useAcpScreen()
  return (
    <div className="space-y-4" data-testid="acp-panel">
      <ErrorBanner message={screen.integrationsError} />
      <ErrorBanner message={screen.error} />
      {!screen.view && !screen.integrationsError && (
        <p role="status" className="text-caption text-text-muted">
          {t('status.loading')}
        </p>
      )}
      {screen.view && screen.view.acpAgents.length === 0 ? (
        <NoAgentsState />
      ) : (
        screen.view && (
          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <AcpSessionList screen={screen} />
            <SessionWorkspace screen={screen} />
          </div>
        )
      )}
    </div>
  )
}
