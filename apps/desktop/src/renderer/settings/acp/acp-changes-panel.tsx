import { X } from 'lucide-react'
import { AcpDiffHunks, DiffStat } from '../../src/components/acp/AcpDiffView'
import { useI18n } from '../../src/hooks/useI18n'
import { changeTotals, type FileChange } from '../../src/lib/acp-diff'
import { relativePath, splitPath } from '../../src/lib/acp-step'
import { ICON_BUTTON } from './acp-styles'

type ChangesPanelProps = { changes: FileChange[]; cwd?: string; onClose: () => void }

/** The name first: in a narrow panel a long folder would push it out of sight. */
function FileName({ path }: { path: string }) {
  const { subject, where } = splitPath(path)
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2 text-caption" title={path}>
      <span className="truncate font-mono text-text-main">{subject}</span>
      <span className="min-w-0 shrink-[9999] truncate text-text-subtle">{where}</span>
    </span>
  )
}

/** Every edit of the session, file by file. Beside the conversation when it fits, over it when it does not. */
export function AcpChangesPanel({ changes, cwd, onClose }: ChangesPanelProps) {
  const { t } = useI18n()
  return (
    <aside
      data-testid="acp-changes-panel"
      aria-label={t('settings.acp.changes.title')}
      className="absolute inset-y-0 right-0 z-10 flex w-[min(26rem,100%)] flex-col border-l border-border-subtle bg-bg-deep shadow-card xl:static xl:shrink-0 xl:shadow-none"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border-subtle px-4">
        <h3 className="min-w-0 flex-1 truncate font-sans text-sm font-semibold">{t('settings.acp.changes.title')}</h3>
        <DiffStat {...changeTotals(changes)} />
        <button
          type="button"
          className={ICON_BUTTON}
          title={t('settings.acp.changes.close')}
          aria-label={t('settings.acp.changes.close')}
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 [scrollbar-width:thin]">
        {changes.map((change) => (
          <details key={change.path} open className="overflow-hidden rounded-xl border border-border-subtle">
            <summary className="flex cursor-pointer items-center gap-3 bg-surface-raise px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
              <FileName path={relativePath(change.path, cwd)} />
              <DiffStat added={change.added} removed={change.removed} />
            </summary>
            <AcpDiffHunks change={change} />
          </details>
        ))}
      </div>
    </aside>
  )
}
