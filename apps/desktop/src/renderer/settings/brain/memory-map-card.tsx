import {
  AuroraField,
  EmptyState,
  formatLocalDate,
  GlassCard,
  GlassSelect,
  GlassToggle,
  SectionLabel,
  StatusPill,
} from '@mika/sdk-ui/settings'
import { Minus, Network, Plus, Scan } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { buildMemoryMap, DEFAULT_OPEN, type MapNode, type MapSource, toggleOpen } from './memory-map'
import { clampK, fitView, type MapView, MemoryMapCanvas } from './memory-map-canvas'
import { MemoryMapDetail } from './memory-map-detail'
import {
  isSuperseded,
  LABEL_KEY,
  matchesOrigin,
  matchesQuery,
  ORIGINS,
  originOf,
  type ProvenanceOrigin,
  toneOf,
} from './memory-provenance'
import type { LearnedFact } from './memory-types'

const TOOL_BTN =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-raise text-text-main transition hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function Toolbar({ onZoom, onReset }: { onZoom: (factor: number) => void; onReset: () => void }) {
  const { t } = useI18n()
  const items = [
    { icon: Plus, label: t('settings.memory.map.zoomIn'), run: () => onZoom(1.25) },
    { icon: Minus, label: t('settings.memory.map.zoomOut'), run: () => onZoom(1 / 1.25) },
    { icon: Scan, label: t('settings.memory.map.reset'), run: onReset },
  ]
  return (
    <div className="flex items-center gap-1.5">
      {items.map(({ icon: Icon, label, run }) => (
        <button key={label} type="button" aria-label={label} title={label} onClick={run} className={TOOL_BTN}>
          <Icon size={14} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

type Props = {
  source: MapSource
  superseded?: LearnedFact[]
  onDeleteFact?: (id: string) => void
  onDeleteEpisode?: (id: string) => void
  onForgetPerson?: (name: string) => void
}

function ProvenanceLegend({ nodes }: { nodes: MapNode[] }) {
  const { t } = useI18n()
  const activeCount = nodes.filter((n) => n.data.kind === 'fact' && !isSuperseded(n.data.fact)).length
  const supersededCount = nodes.filter((n) => n.data.kind === 'fact' && isSuperseded(n.data.fact)).length
  const counts = ORIGINS.map((origin) => ({
    origin,
    count: nodes.filter((node) => originOf(node.data) === origin).length,
  })).filter((entry) => entry.count > 0)
  return (
    <div data-testid="memory-map-provenance-legend" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <StatusPill variant="ok" label={`${t('settings.memory.map.provenance.active')} ${activeCount}`} />
      {supersededCount > 0 && (
        <StatusPill variant="warn" label={`${t('settings.memory.map.provenance.superseded')} ${supersededCount}`} />
      )}
      {counts.map(({ origin, count }) => (
        <span key={origin} className="inline-flex items-center gap-1 text-caption text-text-muted">
          <svg className="h-2 w-2" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="3" className={toneOf(origin)} />
          </svg>
          {t(LABEL_KEY[origin])} {count}
        </span>
      ))}
    </div>
  )
}

function ProvenanceBar({
  map,
  selectedOrigin,
  onOrigin,
  highlight,
  onHighlight,
  showSuperseded,
  onShowSuperseded,
  canShowSuperseded,
  query,
  onQuery,
  highlighted,
}: {
  map: ReturnType<typeof buildMemoryMap>
  selectedOrigin: ProvenanceOrigin | 'all'
  onOrigin: (origin: ProvenanceOrigin | 'all') => void
  highlight: boolean
  onHighlight: (value: boolean) => void
  showSuperseded: boolean
  onShowSuperseded: (value: boolean) => void
  canShowSuperseded: boolean
  query: string
  onQuery: (value: string) => void
  highlighted: number
}) {
  const { t } = useI18n()
  const options = [
    { value: 'all', label: t('settings.memory.map.provenance.all') },
    ...ORIGINS.map((origin) => ({ value: origin, label: t(LABEL_KEY[origin]) })),
  ]
  const filtering = query.trim().length > 0 || (highlight && selectedOrigin !== 'all')
  return (
    <div
      data-testid="memory-map-provenance"
      className="mb-3 space-y-2 rounded-xl border border-border-subtle bg-surface-raise px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <AuroraField
            label={t('settings.memory.map.provenance.searchLabel')}
            hideLabel
            type="search"
            value={query}
            onChange={onQuery}
            placeholder={t('settings.memory.map.provenance.searchPlaceholder')}
          />
        </div>
        <div className="w-48">
          <GlassSelect
            label={t('settings.memory.map.provenance.filterLabel')}
            hideLabel
            value={selectedOrigin}
            options={options}
            onChange={(value) => onOrigin((value as ProvenanceOrigin | 'all') || 'all')}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-44">
          <GlassToggle label={t('settings.memory.map.provenance.highlight')} value={highlight} onChange={onHighlight} />
        </div>
        <div className="min-w-52">
          <GlassToggle
            label={t('settings.memory.map.provenance.showSuperseded')}
            value={showSuperseded}
            disabled={!canShowSuperseded}
            onChange={onShowSuperseded}
          />
        </div>
        <div className="ml-auto">
          <ProvenanceLegend nodes={map.nodes} />
        </div>
      </div>
      {filtering && (
        <p data-testid="memory-map-provenance-count" className="text-caption text-text-muted">
          {t('settings.memory.map.provenance.showing', { shown: highlighted, total: map.nodes.length })}
        </p>
      )}
    </div>
  )
}

/** Interactive provenance graph of what Mika remembers: you, the people in your life and recent moments. */
export function MemoryMapCard({ source, superseded = [], onDeleteFact, onDeleteEpisode, onForgetPerson }: Props) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState<ReadonlySet<string>>(DEFAULT_OPEN)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // null = follow the auto-fit; a pan or zoom freezes the frame the user chose; Center map follows it again.
  const [pinned, setPinned] = useState<MapView | null>(null)
  const [origin, setOrigin] = useState<ProvenanceOrigin | 'all'>('all')
  const [highlight, setHighlight] = useState(true)
  const [showSuperseded, setShowSuperseded] = useState(false)
  const [query, setQuery] = useState('')
  const allFacts = showSuperseded ? [...source.facts, ...superseded] : source.facts
  const labels = {
    root: t('settings.memory.map.root'),
    you: t('settings.memory.map.branch.you'),
    people: t('settings.memory.map.branch.people'),
    moments: t('settings.memory.map.branch.moments'),
    replacedBy: t('settings.memory.map.provenance.replacedBy'),
  }
  const map = buildMemoryMap({ ...source, facts: allFacts }, open, labels)
  const view = pinned ?? fitView(map)
  const updateView = (next: MapView | ((prev: MapView) => MapView)) =>
    setPinned((prev) => (typeof next === 'function' ? next(prev ?? view) : next))
  const selected = map.nodes.find((n) => n.id === selectedId) ?? null
  const empty = source.facts.length + source.people.length + source.episodic.length + superseded.length === 0
  const originMatches = matchesOrigin(map, origin)
  const labelOf = (value: ProvenanceOrigin) => t(LABEL_KEY[value])
  const dimmedIds = new Set(
    map.nodes
      .filter((node) => {
        const dimByOrigin = highlight && origin !== 'all' && !originMatches.has(node.id)
        const dimByQuery = query.trim().length > 0 && !matchesQuery(node, query, labelOf)
        return dimByOrigin || dimByQuery
      })
      .map((node) => node.id),
  )

  const activate = (node: MapNode) => {
    setSelectedId(node.id)
    if (node.expandable) setOpen((prev) => toggleOpen(prev, node.id))
  }
  const zoom = (factor: number) => updateView((v) => ({ ...v, k: clampK(v.k * factor) }))

  return (
    <GlassCard span="full">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel icon={Network}>{t('settings.memory.map.title')}</SectionLabel>
          <p className="mt-1 max-w-2xl text-caption text-text-muted">{t('settings.memory.map.description')}</p>
        </div>
        <Toolbar onZoom={zoom} onReset={() => setPinned(null)} />
      </div>
      <div data-testid="memory-map">
        {empty ? (
          <EmptyState
            icon={Network}
            title={t('settings.memory.map.emptyTitle')}
            hint={t('settings.memory.map.emptyHint')}
          />
        ) : (
          <>
            <ProvenanceBar
              map={map}
              selectedOrigin={origin}
              onOrigin={setOrigin}
              highlight={highlight}
              onHighlight={setHighlight}
              showSuperseded={showSuperseded}
              onShowSuperseded={setShowSuperseded}
              canShowSuperseded={superseded.length > 0}
              query={query}
              onQuery={setQuery}
              highlighted={map.nodes.length - dimmedIds.size}
            />
            <MemoryMapCanvas
              map={map}
              view={view}
              onView={updateView}
              selectedId={selectedId}
              label={t('settings.memory.map.canvasLabel')}
              dimmedIds={dimmedIds}
              onActivate={activate}
            />
          </>
        )}
      </div>
      {!empty && (
        <MemoryMapDetail
          node={selected}
          map={map}
          allFacts={[...source.facts, ...superseded]}
          formatDate={(ts) => formatLocalDate(ts, locale)}
          onSelect={setSelectedId}
          onDeleteFact={onDeleteFact}
          onDeleteEpisode={onDeleteEpisode}
          onForgetPerson={onForgetPerson}
        />
      )}
    </GlassCard>
  )
}
