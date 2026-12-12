import { StatusPill } from '@mika/sdk-ui/settings'
import { useI18n } from '../../src/hooks/useI18n'
import type { MapNode } from './memory-map'

type Props = { node: MapNode | null; formatDate: (ts: number) => string }

function Body({ node, formatDate }: { node: MapNode; formatDate: (ts: number) => string }) {
  const { t } = useI18n()
  const d = node.data
  switch (d.kind) {
    case 'fact':
      return (
        <>
          <p className="text-sm text-text-main">{d.fact.fact}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StatusPill
              variant="info"
              label={t('settings.memory.map.detail.confidence', { value: Math.round(d.fact.confidence * 100) })}
            />
            <StatusPill
              variant="neutral"
              label={t('settings.memory.map.detail.learned', { date: formatDate(d.fact.updatedAt) })}
            />
          </div>
        </>
      )
    case 'episode':
      return (
        <>
          <p className="text-sm text-text-main">{d.memory.content}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StatusPill variant="neutral" label={d.memory.type} />
            <StatusPill variant="neutral" label={formatDate(d.memory.timestamp)} />
          </div>
        </>
      )
    case 'person':
      return (
        <>
          <p className="text-sm font-semibold text-text-main">{d.name}</p>
          {d.aliases.length > 0 && (
            <p className="mt-1 text-caption text-text-muted">
              {t('settings.memory.map.detail.aliases', { names: d.aliases.join(', ') })}
            </p>
          )}
          {d.notes.map((n) => (
            <p key={n} className="mt-1 text-caption text-text-muted">
              {n}
            </p>
          ))}
          <div className="mt-2">
            <StatusPill variant="info" label={t('settings.memory.map.detail.facts', { count: d.facts })} />
          </div>
        </>
      )
    case 'branch':
      return (
        <p className="text-sm text-text-main">
          {t('settings.memory.map.detail.shown', { shown: d.shown, total: d.total })}
        </p>
      )
    default:
      return <p className="text-sm text-text-main">{t('settings.memory.map.detail.root')}</p>
  }
}

export function MemoryMapDetail({ node, formatDate }: Props) {
  const { t } = useI18n()
  return (
    <div
      className="mt-3 rounded-xl border border-border-subtle bg-surface-raise px-4 py-3"
      data-testid="memory-map-detail"
      aria-live="polite"
    >
      {node ? (
        <Body node={node} formatDate={formatDate} />
      ) : (
        <p className="text-caption text-text-muted">{t('settings.memory.map.detail.hint')}</p>
      )}
      <p className="mt-2 text-micro text-text-subtle">{t('settings.memory.map.readonly')}</p>
    </div>
  )
}
