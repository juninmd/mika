import { StatusPill } from '@mika/sdk-ui/settings'
import { ConfirmButton } from '../../src/components/settings/RichSettingBlocks'
import { useI18n } from '../../src/hooks/useI18n'
import type { MapNode, MemoryMap } from './memory-map'
import {
  LABEL_KEY,
  originOf,
  type ProvenanceOrigin,
  type ReplacementChain,
  relatedNodes,
  replacementChain,
} from './memory-provenance'
import type { LearnedFact } from './memory-types'

type Props = {
  node: MapNode | null
  map: MemoryMap
  allFacts: LearnedFact[]
  formatDate: (ts: number) => string
  onSelect: (id: string) => void
  onDeleteFact?: (id: string) => void
  onDeleteEpisode?: (id: string) => void
  onForgetPerson?: (name: string) => void
}

const ORIGIN_VARIANT: Record<ProvenanceOrigin, 'ok' | 'warn' | 'info' | 'neutral' | 'accent'> = {
  conversation: 'info',
  manual: 'accent',
  vision: 'ok',
  gamer: 'warn',
  consolidated: 'neutral',
  social: 'neutral',
}

function OriginPill({ node }: { node: MapNode }) {
  const { t } = useI18n()
  const origin = originOf(node.data)
  return (
    <StatusPill
      variant={ORIGIN_VARIANT[origin]}
      label={t('settings.memory.map.provenance.origin', { origin: t(LABEL_KEY[origin]) })}
    />
  )
}

function ReplacementNote({ chain }: { chain: ReplacementChain }) {
  const { t } = useI18n()
  return (
    <>
      {chain.replaced.length > 0 && (
        <p data-testid="provenance-replaced" className="mt-1.5 text-caption text-text-muted">
          {t('settings.memory.map.provenance.replaced')}: {chain.replaced.map((f) => f.fact).join(' · ')}
        </p>
      )}
      {chain.replacedBy && (
        <p data-testid="provenance-replaced-by" className="mt-1 text-caption text-text-muted">
          {t('settings.memory.map.provenance.replacedBy')}: {chain.replacedBy.fact}
        </p>
      )}
    </>
  )
}

function RelatedNodes({ nodes, onSelect }: { nodes: MapNode[]; onSelect: (id: string) => void }) {
  const { t } = useI18n()
  if (nodes.length === 0) return null
  return (
    <div data-testid="memory-map-provenance-related" className="mt-2">
      <p className="text-micro uppercase tracking-[0.12em] text-text-subtle">
        {t('settings.memory.map.provenance.related')}
      </p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {nodes.slice(0, 6).map((node) => (
          <button
            key={node.id}
            type="button"
            onClick={() => onSelect(node.id)}
            className="rounded-lg border border-border-subtle bg-surface-raise px-2 py-1 text-caption text-text-main transition hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {node.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ForgetAction({
  label,
  confirmLabel,
  ariaLabel,
  onConfirm,
}: {
  label: string
  confirmLabel: string
  ariaLabel: string
  onConfirm: () => void
}) {
  return (
    <div className="mt-3">
      <ConfirmButton label={label} confirmLabel={confirmLabel} ariaLabel={ariaLabel} onConfirm={onConfirm} />
    </div>
  )
}

function Body({
  node,
  map,
  allFacts,
  formatDate,
  onSelect,
  onDeleteFact,
  onDeleteEpisode,
  onForgetPerson,
}: Props & { node: MapNode }) {
  const { t } = useI18n()
  const d = node.data
  const related = relatedNodes(map, node.id, allFacts)
  if (d.kind === 'fact') {
    const chain = replacementChain(allFacts, d.fact.id)
    const superseded = d.fact.active === false || Boolean(d.fact.supersededBy)
    return (
      <>
        <p className="text-sm text-text-main">{d.fact.fact}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <OriginPill node={node} />
          <StatusPill
            variant={superseded ? 'warn' : 'ok'}
            label={
              superseded ? t('settings.memory.map.provenance.superseded') : t('settings.memory.map.provenance.active')
            }
          />
          <StatusPill
            variant="info"
            label={t('settings.memory.map.detail.confidence', { value: Math.round(d.fact.confidence * 100) })}
          />
          {d.fact.createdAt !== undefined && (
            <StatusPill
              variant="neutral"
              label={t('settings.memory.map.provenance.created', { date: formatDate(d.fact.createdAt) })}
            />
          )}
          <StatusPill
            variant="neutral"
            label={t('settings.memory.map.detail.learned', { date: formatDate(d.fact.updatedAt) })}
          />
        </div>
        {d.fact.sourceTurnId && (
          <p data-testid="memory-map-provenance-turn" className="mt-1.5 text-caption text-text-muted">
            {t('settings.memory.map.provenance.turn', { id: d.fact.sourceTurnId })}
          </p>
        )}
        <ReplacementNote chain={chain} />
        <RelatedNodes nodes={related} onSelect={onSelect} />
        {onDeleteFact && (
          <ForgetAction
            label={t('settings.memory.map.provenance.forgetFact')}
            confirmLabel={t('settings.memory.panel.deleteButton')}
            ariaLabel={`${t('settings.memory.map.provenance.forgetFact')}: ${d.fact.fact}`}
            onConfirm={() => onDeleteFact(d.fact.id)}
          />
        )}
      </>
    )
  }
  if (d.kind === 'episode') {
    return (
      <>
        <p className="text-sm text-text-main">{d.memory.content}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <OriginPill node={node} />
          <StatusPill variant="neutral" label={d.memory.type} />
          <StatusPill variant="neutral" label={formatDate(d.memory.timestamp)} />
        </div>
        <RelatedNodes nodes={related} onSelect={onSelect} />
        {onDeleteEpisode && (
          <ForgetAction
            label={t('settings.memory.map.provenance.forgetEpisode')}
            confirmLabel={t('settings.memory.panel.deleteButton')}
            ariaLabel={`${t('settings.memory.map.provenance.forgetEpisode')}: ${d.memory.content}`}
            onConfirm={() => onDeleteEpisode(d.memory.id)}
          />
        )}
      </>
    )
  }
  if (d.kind === 'person') {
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
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <OriginPill node={node} />
          <StatusPill variant="info" label={t('settings.memory.map.detail.facts', { count: d.facts })} />
        </div>
        <RelatedNodes nodes={related} onSelect={onSelect} />
        {onForgetPerson && d.personRecordId && (
          <ForgetAction
            label={t('settings.memory.map.provenance.forgetPerson')}
            confirmLabel={t('settings.memory.panel.forgetButton')}
            ariaLabel={`${t('settings.memory.map.provenance.forgetPerson')}: ${d.name}`}
            onConfirm={() => onForgetPerson(d.name)}
          />
        )}
      </>
    )
  }
  if (d.kind === 'branch') {
    return (
      <>
        <p className="text-sm text-text-main">
          {t('settings.memory.map.detail.shown', { shown: d.shown, total: d.total })}
        </p>
        <div className="mt-2">
          <OriginPill node={node} />
        </div>
        <RelatedNodes nodes={related} onSelect={onSelect} />
      </>
    )
  }
  return <p className="text-sm text-text-main">{t('settings.memory.map.detail.root')}</p>
}

export function MemoryMapDetail({
  node,
  map,
  allFacts,
  formatDate,
  onSelect,
  onDeleteFact,
  onDeleteEpisode,
  onForgetPerson,
}: Props) {
  const { t } = useI18n()
  return (
    <div
      className="mt-3 rounded-xl border border-border-subtle bg-surface-raise px-4 py-3"
      data-testid="memory-map-detail"
      aria-live="polite"
    >
      {node ? (
        <Body
          key={node.id}
          node={node}
          map={map}
          allFacts={allFacts}
          formatDate={formatDate}
          onSelect={onSelect}
          onDeleteFact={onDeleteFact}
          onDeleteEpisode={onDeleteEpisode}
          onForgetPerson={onForgetPerson}
        />
      ) : (
        <p className="text-caption text-text-muted">{t('settings.memory.map.detail.hint')}</p>
      )}
      <p className="mt-2 text-micro text-text-subtle">{t('settings.memory.map.provenance.safeHint')}</p>
    </div>
  )
}
