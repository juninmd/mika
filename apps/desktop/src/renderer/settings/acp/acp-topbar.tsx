import { FileDiff, Folder, X } from 'lucide-react'
import { DiffStat } from '../../src/components/acp/AcpDiffView'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'
import { changeTotals, type FileChange } from '../../src/lib/acp-diff'
import { AcpSessionTitle } from './acp-session-title'
import { ICON_BUTTON } from './acp-styles'
import { AcpUsageMeter } from './acp-usage-meter'
import { basename, statusLabelKey } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

type TopbarProps = { screen: AcpScreen; changes: FileChange[]; changesOpen: boolean; onToggleChanges: () => void }

export function AcpTopbar({ screen, changes, changesOpen, onToggleChanges }: TopbarProps) {
  const { t } = useI18n()
  const active = screen.activeSession
  if (!active) return null
  return (
    <header
      data-testid="acp-session-header"
      className="flex h-12 shrink-0 items-center gap-3 border-b border-border-subtle px-4"
    >
      <AcpSessionTitle key={active.id} screen={screen} session={active} />
      {active.cwd && (
        <span
          title={active.cwd}
          className="inline-flex max-w-40 shrink-0 items-center gap-1.5 rounded-md bg-surface-raise px-2 py-0.5 text-caption text-text-muted"
        >
          <Folder size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{basename(active.cwd)}</span>
        </span>
      )}
      <span className="ml-auto" />
      <AcpUsageMeter sessionId={active.id} />
      <span className="inline-flex shrink-0 items-center gap-1.5 text-caption text-text-muted">
        <HarnessIcon id={active.agentId} name={active.agentName} />
        {active.agentName || active.agentId} · {t(statusLabelKey(active.status))}
      </span>
      {changes.length > 0 && (
        <button
          type="button"
          data-testid="acp-toggle-changes"
          aria-pressed={changesOpen}
          title={t('settings.acp.changes.title')}
          aria-label={t('settings.acp.changes.title')}
          onClick={onToggleChanges}
          className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
            changesOpen ? 'border-accent-rim bg-accent-soft' : 'border-border-subtle hover:bg-surface-raise'
          }`}
        >
          <FileDiff size={14} className="text-text-muted" aria-hidden="true" />
          <DiffStat {...changeTotals(changes)} />
        </button>
      )}
      {screen.isLive(active) && (
        <button
          type="button"
          className={ICON_BUTTON}
          disabled={screen.busy}
          title={t('settings.acp.sessions.close')}
          aria-label={t('settings.acp.sessions.close')}
          onClick={() => void screen.closeSession(active)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </header>
  )
}
