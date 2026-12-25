import { useI18n } from '../../hooks/useI18n'
import type { DiffLine, FileChange } from '../../lib/acp-diff'
import { withPositionalKeys } from '../../lib/positional-keys'

const LINE_CLASS: Record<DiffLine['kind'], string> = {
  same: 'text-text-muted',
  added: 'bg-ok-soft text-ok',
  removed: 'bg-danger-soft text-danger',
  skipped: 'bg-surface-raise text-text-subtle',
}
const SIGN: Record<DiffLine['kind'], string> = { same: ' ', added: '+', removed: '-', skipped: '⋯' }

export function DiffStat({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="shrink-0 font-mono text-caption tabular-nums">
      {added > 0 && <span className="text-ok">+{added}</span>}
      {added > 0 && removed > 0 && ' '}
      {removed > 0 && <span className="text-danger">−{removed}</span>}
    </span>
  )
}

export function AcpDiffView({ lines }: { lines: DiffLine[] }) {
  const { t } = useI18n()
  const textOf = (line: DiffLine) =>
    line.kind === 'skipped' ? t('settings.acp.changes.skipped', { count: Number(line.text) }) : line.text
  return (
    <div className="overflow-x-auto py-1 font-mono text-caption leading-relaxed">
      <div className="w-max min-w-full">
        {withPositionalKeys(lines, (line) => line.kind).map(({ key, item }) => (
          <div key={key} className={`whitespace-pre px-3 ${LINE_CLASS[item.kind]}`}>
            {`${SIGN[item.kind]} ${textOf(item)}`}
          </div>
        ))}
      </div>
    </div>
  )
}

export function AcpDiffHunks({ change }: { change: FileChange }) {
  return (
    <div className="divide-y divide-border-subtle">
      {withPositionalKeys(change.hunks, () => 'hunk').map(({ key, item }) => (
        <AcpDiffView key={key} lines={item} />
      ))}
    </div>
  )
}
