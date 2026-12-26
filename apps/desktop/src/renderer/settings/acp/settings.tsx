import { EmptyState } from '@mika/sdk-ui/settings'
import { Bot } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { AcpPermissionGate } from '../../src/components/acp/AcpPermissionDialog'
import { useI18n } from '../../src/hooks/useI18n'
import { fileChanges } from '../../src/lib/acp-diff'
import { navigateSettingsTab } from '../../src/lib/settings-navigation'
import { AcpChangesPanel } from './acp-changes-panel'
import { AcpComposer } from './acp-composer'
import { AcpNewSession } from './acp-new-session'
import { AcpSessionList } from './acp-session-list'
import { COLUMN } from './acp-styles'
import { AcpTimeline } from './acp-timeline'
import { AcpTopbar } from './acp-topbar'
import { type AcpScreen, useAcpScreen } from './use-acp-screen'

function ErrorBanner({ message }: { message: string | null | undefined }) {
  if (!message) return null
  return (
    <p role="alert" className="shrink-0 border-b border-danger-rim bg-danger-soft px-4 py-2 text-caption text-danger">
      {message}
    </p>
  )
}

function NoAgentsState() {
  const { t } = useI18n()
  return (
    <div className="flex flex-1 items-center justify-center p-6">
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
    </div>
  )
}

/** Room for the conversation and the changes side by side. */
const hasRoomForChanges = () => window.matchMedia?.('(min-width: 1600px)').matches === true

function Conversation({ screen }: { screen: AcpScreen }) {
  const [changesOpen, setChangesOpen] = useState(hasRoomForChanges)
  const changes = useMemo(() => fileChanges(screen.timeline), [screen.timeline])
  const active = screen.activeSession
  const showChanges = changesOpen && changes.length > 0
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <AcpTopbar
          screen={screen}
          changes={changes}
          changesOpen={showChanges}
          onToggleChanges={() => setChangesOpen(!showChanges)}
        />
        <AcpTimeline
          entries={screen.timeline}
          status={active?.status}
          cwd={active?.cwd}
          onOpenChanges={() => setChangesOpen(true)}
        />
        <div className={`${COLUMN} shrink-0 space-y-3 pb-3 pt-1`}>
          <AcpPermissionGate sessionId={active?.id} variant="embedded" />
          <AcpComposer screen={screen} />
        </div>
      </div>
      {showChanges && <AcpChangesPanel changes={changes} cwd={active?.cwd} onClose={() => setChangesOpen(false)} />}
    </div>
  )
}

function Workspace({ screen }: { screen: AcpScreen }) {
  return (
    <div className="flex min-h-0 flex-1">
      <AcpSessionList screen={screen} />
      {screen.activeSession ? (
        <Conversation key={screen.activeSession.id} screen={screen} />
      ) : (
        <AcpNewSession screen={screen} />
      )}
    </div>
  )
}

export function AcpPanel() {
  const { t } = useI18n()
  const screen = useAcpScreen()
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="acp-panel">
      <h2 className="sr-only">{t('settings.acp.tab.label')}</h2>
      <ErrorBanner message={screen.integrationsError} />
      <ErrorBanner message={screen.error} />
      {!screen.view && !screen.integrationsError && (
        <p role="status" className="p-6 text-caption text-text-muted">
          {t('status.loading')}
        </p>
      )}
      {screen.view && (screen.view.acpAgents.length === 0 ? <NoAgentsState /> : <Workspace screen={screen} />)}
    </div>
  )
}
