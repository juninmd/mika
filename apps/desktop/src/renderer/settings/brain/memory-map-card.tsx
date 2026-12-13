import { EmptyState, formatLocalDate, GlassCard, SectionLabel } from '@mika/sdk-ui/settings'
import { Minus, Network, Plus, Scan } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { buildMemoryMap, DEFAULT_OPEN, type MapNode, type MapSource, toggleOpen } from './memory-map'
import { clampK, fitView, type MapView, MemoryMapCanvas } from './memory-map-canvas'
import { MemoryMapDetail } from './memory-map-detail'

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

/** Read-only mind map of what Mika remembers: you, the people in your life and recent moments. */
export function MemoryMapCard({ source }: { source: MapSource }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState<ReadonlySet<string>>(DEFAULT_OPEN)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // null = follow the auto-fit; a pan or zoom freezes the frame the user chose; Center map follows it again.
  const [pinned, setPinned] = useState<MapView | null>(null)
  const labels = {
    root: t('settings.memory.map.root'),
    you: t('settings.memory.map.branch.you'),
    people: t('settings.memory.map.branch.people'),
    moments: t('settings.memory.map.branch.moments'),
  }
  const map = buildMemoryMap(source, open, labels)
  const view = pinned ?? fitView(map)
  const updateView = (next: MapView | ((prev: MapView) => MapView)) =>
    setPinned((prev) => (typeof next === 'function' ? next(prev ?? view) : next))
  const selected = map.nodes.find((n) => n.id === selectedId) ?? null
  const empty = source.facts.length + source.people.length + source.episodic.length === 0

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
          <MemoryMapCanvas
            map={map}
            view={view}
            onView={updateView}
            selectedId={selectedId}
            label={t('settings.memory.map.canvasLabel')}
            onActivate={activate}
          />
        )}
      </div>
      {!empty && <MemoryMapDetail node={selected} formatDate={(ts) => formatLocalDate(ts, locale)} />}
    </GlassCard>
  )
}
