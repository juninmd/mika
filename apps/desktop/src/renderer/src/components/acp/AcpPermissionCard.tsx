import type { AcpPermissionOption, AcpPermissionRequestPayload } from '@mika/sdk/contracts'
import { ShieldAlert, X } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { collapseUnchanged, lineDiff } from '../../lib/acp-diff'
import { withPositionalKeys } from '../../lib/positional-keys'
import { ActionSummary } from '../ActionSummary'
import { AcpDiffView } from './AcpDiffView'
import {
  type DiffEntry,
  formatArguments,
  normalizeDiffEntries,
  permissionContextLines,
  permissionOptionLabel,
  permissionOptionTone,
} from './acp-permission-view'

const OPTION_BASE =
  'rounded-lg border px-3 py-1.5 text-caption font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'
const OPTION_CLASS: Record<string, string> = {
  primary: `${OPTION_BASE} border-transparent bg-text-main text-bg-deep hover:opacity-85`,
  secondary: `${OPTION_BASE} border-border-strong text-text-main hover:bg-surface-raise`,
  danger: `${OPTION_BASE} border-danger-rim text-danger hover:bg-danger-soft`,
  ghost: `${OPTION_BASE} border-border-subtle text-text-main hover:bg-surface-raise`,
}
const PANEL = 'rounded-xl border border-border-subtle bg-surface-sunken'

function OptionButton({
  option,
  busy,
  onPick,
}: {
  option: AcpPermissionOption
  busy: boolean
  onPick: (optionId: string) => void
}) {
  const { t } = useI18n()
  const tone = permissionOptionTone(option)
  return (
    <button
      type="button"
      data-testid="acp-permission-option"
      data-option-id={option.optionId}
      data-tone={tone}
      title={option.optionId}
      disabled={busy}
      className={OPTION_CLASS[tone]}
      onClick={() => onPick(option.optionId)}
    >
      {permissionOptionLabel(option, t)}
    </button>
  )
}

function DiffEntryView({ entry }: { entry: DiffEntry }) {
  const edited = entry.oldText !== undefined || entry.newText !== undefined
  return (
    <div className={`${PANEL} overflow-hidden`}>
      {entry.path && (
        <p className="border-b border-border-subtle px-3 py-1.5 font-mono text-caption text-text-muted">{entry.path}</p>
      )}
      {entry.text && <pre className="overflow-x-auto whitespace-pre-wrap px-3 py-2 text-caption">{entry.text}</pre>}
      {edited && (
        <div className="max-h-60 overflow-y-auto">
          <AcpDiffView lines={collapseUnchanged(lineDiff(entry.oldText ?? '', entry.newText ?? ''))} />
        </div>
      )}
    </div>
  )
}

function DiffPreview({ diff }: { diff: unknown }) {
  const { t } = useI18n()
  const entries = normalizeDiffEntries(diff)
  if (entries.length === 0) return null
  return (
    <section aria-label={t('acp.permission.diff')} className="mt-3 space-y-2">
      {withPositionalKeys(entries, (entry) => entry.path ?? '').map(({ key, item }) => (
        <DiffEntryView key={key} entry={item} />
      ))}
    </section>
  )
}

export type AcpPermissionCardProps = {
  request: AcpPermissionRequestPayload
  busy?: boolean
  error?: string | null
  onResolve: (optionId: string | null) => void
  compact?: boolean
}

/** Exact harness options for one `session/request_permission`; used standalone and in the modal. */
export function AcpPermissionCard({
  request,
  busy = false,
  error,
  onResolve,
  compact = false,
}: AcpPermissionCardProps) {
  const { t } = useI18n()
  const context = permissionContextLines(request)
  const args = formatArguments(request.arguments)
  return (
    <div
      data-testid="acp-permission-card"
      className={compact ? 'rounded-2xl border border-warn-rim bg-bg-surface p-4 shadow-soft' : 'p-5'}
    >
      <div className="flex items-start gap-3">
        <ShieldAlert size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-caption font-medium text-text-muted">{t('acp.permission.title')}</h2>
          <p className="mt-0.5 break-words text-sm font-semibold text-text-main">{request.title}</p>
          {!compact && (
            <p className="mt-1 text-caption text-text-muted">
              {t('acp.permission.agent')}: <span className="text-text-main">{context.agent}</span>
              {' · '}
              {t('acp.permission.session')}: <code className="font-mono">{context.session}</code>
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={t('acp.permission.dismiss')}
          title={t('acp.permission.cancel')}
          disabled={busy}
          onClick={() => onResolve(null)}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3">
        <ActionSummary requestId={request.requestId} />
      </div>

      {args && (
        <section
          data-testid="acp-permission-arguments"
          aria-label={t('acp.permission.arguments')}
          className={`${PANEL} mt-3 max-h-40 overflow-y-auto px-3 py-2`}
        >
          <pre className="whitespace-pre-wrap font-mono text-caption text-text-main">{args}</pre>
        </section>
      )}
      <DiffPreview diff={request.diff} />

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
        >
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {request.options.map((option) => (
          <OptionButton key={option.optionId} option={option} busy={busy} onPick={onResolve} />
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve(null)}
          className="ml-auto rounded-lg px-3 py-1.5 text-caption text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          {t('acp.permission.cancel')}
        </button>
      </div>
      <p className="mt-2 text-caption text-text-subtle">{t(busy ? 'acp.permission.sending' : 'acp.permission.hint')}</p>
    </div>
  )
}
