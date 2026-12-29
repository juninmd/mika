import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { type MapEdge, type MapNode, type MemoryMap, widthOf } from './memory-map'
import { isSuperseded, LABEL_KEY, originOf, toneOf } from './memory-provenance'

export type MapView = { x: number; y: number; k: number }
export const VIEW_W = 1000
export const VIEW_H = 620
export const MIN_K = 0.35
export const MAX_K = 2.5

/** Zoom and pan that frame every node with a margin, so nothing starts clipped at an edge. */
export function fitView(map: MemoryMap): MapView {
  const pad = 40
  const xs = map.nodes.flatMap((n) => [n.x - widthOf(n.label) / 2, n.x + widthOf(n.label) / 2])
  const ys = map.nodes.flatMap((n) => [n.y - NODE_H / 2, n.y + NODE_H / 2])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const k = clampK(Math.min(1.1, VIEW_W / (x1 - x0 + pad * 2), VIEW_H / (y1 - y0 + pad * 2)))
  return { k, x: (-(x0 + x1) / 2) * k, y: (-(y0 + y1) / 2) * k }
}

export const NODE_H = 28
export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k))

const NODE_STYLE: Record<MapNode['data']['kind'], string> = {
  root: 'fill-accent-soft stroke-accent',
  branch: 'fill-accent-soft stroke-accent',
  person: 'fill-info-soft stroke-info-rim',
  fact: 'fill-surface-raise-strong stroke-border-subtle',
  episode: 'fill-surface-raise-strong stroke-border-subtle',
}
const TEXT_STYLE: Record<MapNode['data']['kind'], string> = {
  root: 'fill-text-main font-bold',
  branch: 'fill-text-main font-bold',
  person: 'fill-text-main font-semibold',
  fact: 'fill-text-main',
  episode: 'fill-text-muted',
}

function Edge({
  edge,
  from,
  to,
  dur,
  dimmed,
}: {
  edge: MapEdge
  from: MapNode
  to: MapNode
  dur: number
  dimmed: boolean
}) {
  const replacement = edge.kind === 'replacement'
  return (
    <g data-edge-kind={edge.kind ?? 'tree'} data-from={edge.from} data-to={edge.to}>
      <motion.line
        x1={from.x}
        y1={from.y}
        initial={{ x2: from.x, y2: from.y, opacity: 0 }}
        animate={{ x2: to.x, y2: to.y, opacity: dimmed ? 0.25 : 1 }}
        exit={{ x2: from.x, y2: from.y, opacity: 0 }}
        transition={{ duration: dur }}
        className={replacement ? 'stroke-warn-rim' : 'stroke-border-strong'}
        strokeWidth={replacement ? 2 : 1.5}
        strokeDasharray={replacement ? '5 4' : undefined}
      />
      {edge.label && (
        <motion.text
          x={(from.x + to.x) / 2}
          y={(from.y + to.y) / 2 - 5}
          textAnchor="middle"
          initial={{ opacity: 0 }}
          animate={{ opacity: dimmed ? 0.25 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur }}
          className={replacement ? 'fill-warn text-micro' : 'fill-text-subtle text-micro'}
        >
          {edge.label}
        </motion.text>
      )}
    </g>
  )
}

type NodeProps = {
  node: MapNode
  origin: { x: number; y: number }
  selected: boolean
  dur: number
  dimmed: boolean
  onActivate: (node: MapNode) => void
}

function nodeVisual(node: MapNode, dimmed: boolean) {
  const provenance = originOf(node.data)
  const superseded = node.data.kind === 'fact' && isSuperseded(node.data.fact)
  const opacity = dimmed ? 0.3 : superseded ? 0.65 : 1
  const dash = node.data.kind === 'episode' ? '4 3' : superseded ? '5 3' : undefined
  return { provenance, superseded, opacity, dash }
}

function Node({ node, origin, selected, dur, dimmed, onActivate }: NodeProps) {
  const { t } = useI18n()
  const w = widthOf(node.label)
  const kind = node.data.kind
  const { provenance, superseded, opacity, dash } = nodeVisual(node, dimmed)
  const activate = () => onActivate(node)
  return (
    <motion.g
      initial={{ x: origin.x, y: origin.y, opacity: 0 }}
      animate={{ x: node.x, y: node.y, opacity }}
      exit={{ x: origin.x, y: origin.y, opacity: 0 }}
      transition={{ duration: dur }}
      role="button"
      tabIndex={0}
      aria-label={`${node.label}: ${t(LABEL_KEY[provenance])}`}
      aria-expanded={node.expandable ? node.open : undefined}
      aria-pressed={node.expandable ? undefined : selected}
      data-node-id={node.id}
      data-provenance-origin={provenance}
      data-superseded={superseded ? 'true' : 'false'}
      data-dimmed={dimmed ? 'true' : 'false'}
      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-focus [&:focus-visible>rect]:stroke-2"
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        activate()
      }}
    >
      <rect
        x={-w / 2}
        y={-NODE_H / 2}
        width={w}
        height={NODE_H}
        rx={NODE_H / 2}
        strokeWidth={selected ? 2.5 : kind === 'root' ? 2 : 1.25}
        strokeDasharray={dash}
        className={`${NODE_STYLE[kind]} ${superseded ? 'stroke-warn-rim' : ''} transition-[stroke-width]`}
      />
      {kind !== 'root' && <circle cx={-w / 2 + 12} cy={0} r={3.5} className={toneOf(provenance)} />}
      <text
        textAnchor="middle"
        dominantBaseline="central"
        className={`pointer-events-none select-none text-caption ${TEXT_STYLE[kind]}`}
      >
        {node.label}
      </text>
    </motion.g>
  )
}

/** Wheel zoom needs a non-passive listener, otherwise the settings page scrolls under the map. */
function useWheelZoom(ref: React.RefObject<SVGSVGElement | null>, zoomBy: (factor: number) => void) {
  const latest = useRef(zoomBy)
  latest.current = zoomBy
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      latest.current(e.deltaY < 0 ? 1.12 : 1 / 1.12)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ref])
}

type CanvasProps = {
  map: MemoryMap
  view: MapView
  onView: (view: MapView | ((prev: MapView) => MapView)) => void
  selectedId: string | null
  label: string
  dimmedIds?: ReadonlySet<string>
  onActivate: (node: MapNode) => void
}

export function MemoryMapCanvas({ map, view, onView, selectedId, label, dimmedIds, onActivate }: CanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const reduced = useReducedMotion()
  const dur = reduced ? 0 : 0.45
  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  useWheelZoom(svgRef, (f) => onView((v) => ({ ...v, k: clampK(v.k * f) })))

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const scale = VIEW_W / e.currentTarget.getBoundingClientRect().width
    const dx = (e.clientX - d.x) * scale
    const dy = (e.clientY - d.y) * scale
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    // Capture only once a real drag starts, so a plain click still reaches the node under the pointer.
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId)
    d.moved = true
    setDragging(true)
    d.x = e.clientX
    d.y = e.clientY
    onView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }
  const endDrag = () => {
    drag.current = null
    setDragging(false)
  }

  return (
    <svg
      ref={svgRef}
      aria-label={label}
      data-testid="memory-map-canvas"
      data-view={`${view.x.toFixed(0)},${view.y.toFixed(0)},${view.k.toFixed(2)}`}
      viewBox={`${-VIEW_W / 2} ${-VIEW_H / 2} ${VIEW_W} ${VIEW_H}`}
      className={`h-[620px] w-full touch-none select-none rounded-xl border border-border-subtle bg-surface-raise ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <g
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          transition: dragging || reduced ? 'none' : `transform ${dur}s ease-out`,
        }}
      >
        <AnimatePresence>
          {map.edges.map((e) => {
            const from = byId.get(e.from)
            const to = byId.get(e.to)
            const dimmed = Boolean(dimmedIds?.has(e.from) || dimmedIds?.has(e.to))
            return from && to ? <Edge key={e.id} edge={e} from={from} to={to} dur={dur} dimmed={dimmed} /> : null
          })}
        </AnimatePresence>
        <AnimatePresence>
          {map.nodes.map((n) => (
            <Node
              key={n.id}
              node={n}
              origin={byId.get(n.parentId ?? '') ?? n}
              selected={selectedId === n.id}
              dur={dur}
              dimmed={Boolean(dimmedIds?.has(n.id))}
              onActivate={onActivate}
            />
          ))}
        </AnimatePresence>
      </g>
    </svg>
  )
}
