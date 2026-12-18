import type { AcpPermissionOption, AcpPermissionRequestPayload } from '@mika/sdk/contracts'
import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { ShieldAlert, X } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import {
  formatArguments,
  normalizeDiffEntries,
  permissionContextLines,
  permissionOptionLabel,
  permissionOptionTone,
} from './acp-permission-view'

const OPTION_CLASS: Record<string, string> = {
  primary:
    'rounded-xl border border-accent-rim bg-accent-soft px-4 py-2.5 text-sm font-bold text-text-main transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50',
  secondary:
    'rounded-xl border border-border-strong bg-surface-raise px-4 py-2.5 text-sm font-semibold text-text-main transition hover:border-accent-rim hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50',
  danger:
    'rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-sm font-bold text-danger transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50',
  ghost:
    'rounded-xl border border-border-subtle bg-surface-raise/60 px-4 py-2.5 text-sm font-medium text-text-main transition hover:border-border-strong hover:bg-surface-raise focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50',
}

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
      disabled={busy}
      className={OPTION_CLASS[tone]}
      onClick={() => onPick(option.optionId)}
    >
      <span className="block text-left">{permissionOptionLabel(option, t)}</span>
      <code className="block text-left text-micro font-normal opacity-70">{option.optionId}</code>
    </button>
  )
}

function DiffPreview({ diff }: { diff: unknown }) {
  const { t } = useI18n()
  const entries = normalizeDiffEntries(diff)
  if (entries.length === 0) return null
  return (
    <section className="mt-3">
      <p className="text-micro font-semibold uppercase tracking-[0.12em] text-text-muted">{t('acp.permission.diff')}</p>
      <div className="mt-1 space-y-2">
        {entries.map((entry, index) => (
          <div key={`diff-${entry.path ?? index}`} className="rounded-lg border border-border-subtle bg-bg-deep/60 p-2">
            {entry.path && <p className="mb-1 font-mono text-caption text-text-muted">{entry.path}</p>}
            {entry.text && (
              <pre className="overflow-x-auto whitespace-pre-wrap text-caption text-text-main">{entry.text}</pre>
            )}
            {entry.oldText !== undefined && (
              <pre className="overflow-x-auto whitespace-pre-wrap text-caption text-danger">- {entry.oldText}</pre>
            )}
            {entry.newText !== undefined && (
              <pre className="overflow-x-auto whitespace-pre-wrap text-caption text-ok">+ {entry.newText}</pre>
            )}
          </div>
        ))}
      </div>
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
  const body = (
    <>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 text-warn" aria-hidden="true">
          <ShieldAlert size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-text-main">
              {t('acp.permission.title')}
            </h2>
            {request.kind && <StatusPill variant="warn" label={request.kind} />}
          </div>
          <p className="mt-1 text-sm font-semibold text-text-main">{request.title}</p>
          <p className="mt-1 text-caption text-text-muted">
            {t('acp.permission.agent')}: <span className="text-text-main">{context.agent}</span>
            {' · '}
            {t('acp.permission.session')}: <code className="font-mono text-text-main">{context.session}</code>
          </p>
        </div>
        <button
          type="button"
          aria-label={t('acp.permission.dismiss')}
          title={t('acp.permission.cancel')}
          disabled={busy}
          onClick={() => onResolve(null)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {args && (
        <section className="mt-3">
          <p className="text-micro font-semibold uppercase tracking-[0.12em] text-text-muted">
            {t('acp.permission.arguments')}
          </p>
          <pre
            data-testid="acp-permission-arguments"
            className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border-subtle bg-bg-deep/60 p-2 font-mono text-caption text-text-main"
          >
            {args}
          </pre>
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

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {request.options.map((option) => (
          <OptionButton key={option.optionId} option={option} busy={busy} onPick={onResolve} />
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-caption text-text-subtle">{busy ? t('acp.permission.sending') : t('acp.permission.hint')}</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve(null)}
          className="rounded-lg border border-border-subtle px-3 py-1.5 text-caption font-medium text-text-muted transition hover:border-border-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          {t('acp.permission.cancel')}
        </button>
      </div>
    </>
  )
  return compact ? (
    <div
      data-testid="acp-permission-card"
      className="rounded-xl border border-warn-rim bg-surface-raise p-4 shadow-soft"
    >
      {body}
    </div>
  ) : (
    <GlassCard hover={false} data-testid="acp-permission-card" className="w-full">
      {body}
    </GlassCard>
  )
}
