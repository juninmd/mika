import { Minus, Plus, Scan } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { IconButton } from './IconButton'
import { frameShape, layerOf, type MapView, moved, type Point, viewOf, zoomed } from './map-view'
import { Picture } from './Picture'
import { fieldText, listOf } from './widget-data'

const STEP = 1.5
/** Of the frame, for each press of an arrow. */
const NUDGE = 15
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-NUDGE, 0],
  ArrowRight: [NUDGE, 0],
  ArrowUp: [0, -NUDGE],
  ArrowDown: [0, NUDGE],
}

type Place = Point & { title: string; detail: string; kind: string }

function placesOf(markers: unknown): Place[] {
  return listOf(markers).flatMap((marker) => {
    const { x, y } = (marker ?? {}) as Record<string, unknown>
    if (typeof x !== 'number' || typeof y !== 'number') return []
    const [title, detail, kind] = ['title', 'detail', 'kind'].map((key) => fieldText(marker, key))
    return [{ x, y, title, detail, kind }]
  })
}

/** The part of the map in sight, moved with the pointer or the arrows. */
function useMapView(shape: number, places: Place[]) {
  const spots = JSON.stringify(places.map(({ x, y }) => ({ x, y })))
  const [view, setView] = useState<MapView>(() => viewOf(places))
  useEffect(() => setView(viewOf(JSON.parse(spots))), [spots])
  const held = useRef<(Point & { pointer: number }) | null>(null)
  const release = ({ pointerId }: PointerEvent<HTMLElement>) => {
    if (held.current?.pointer === pointerId) held.current = null
  }
  const move = (right: number, down: number) => setView((now) => moved(shape, now, right, down))
  return {
    view,
    setView,
    drag: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        // One finger moves the map: with two, it would jump from one to the other.
        if (held.current || event.button !== 0) return
        held.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId }
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (held.current?.pointer !== event.pointerId) return
        const { width, height } = event.currentTarget.getBoundingClientRect()
        move(((held.current.x - event.clientX) / width) * 100, ((held.current.y - event.clientY) / height) * 100)
        held.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId }
      },
      onPointerUp: release,
      onPointerCancel: release,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const by = ARROWS[event.key]
        if (!by) return
        event.preventDefault()
        move(...by)
      },
    },
  }
}

/** With more than this, the numbers would cover each other and the map: a pin is a dot until it is picked. */
const CROWD = 12

/** What of the map to show: a wiki marks everything, from the shops to the corners of a room. */
function Kinds({ kinds, only, onPick }: { kinds: string[]; only: string; onPick: (kind: string) => void }) {
  const { t } = useI18n()
  return (
    <fieldset className="flex min-w-0 flex-wrap gap-1.5">
      <legend className="sr-only">{t('widgets.map.show')}</legend>
      {['', ...kinds].map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === only}
          onClick={() => onPick(kind)}
          className="min-h-6 rounded-full border border-border-subtle px-2.5 py-0.5 text-caption text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-text-main"
        >
          {kind || t('widgets.map.all')}
        </button>
      ))}
    </fieldset>
  )
}

type GameMapProps = { image: string; title: string; markers: unknown }

export function GameMap({ image, title, markers }: GameMapProps) {
  const { t } = useI18n()
  const every = placesOf(markers)
  const kinds = [...new Set(every.map(({ kind }) => kind).filter(Boolean))]
  const [only, setOnly] = useState('')
  // The next map comes to the same card, and may not have the kind that was picked.
  const places = kinds.includes(only) ? every.filter(({ kind }) => kind === only) : every
  const isCrowded = places.length > CROWD
  const [shape, setShape] = useState(1)
  const { view, setView, drag } = useMapView(shape, places)
  const [picked, setPicked] = useState(0)
  const place = places[picked]
  const layer = layerOf(shape, view)
  const pick = (index: number) => {
    setPicked(index)
    setView((now) => ({ zoom: Math.max(now.zoom, viewOf([places[index]]).zoom), center: places[index] }))
  }
  return (
    <div className="min-w-0 space-y-2">
      {every.length > CROWD && kinds.length > 1 && (
        <Kinds
          kinds={kinds}
          only={kinds.includes(only) ? only : ''}
          onPick={(kind) => {
            setOnly(kind)
            setPicked(0)
          }}
        />
      )}
      <div className="relative">
        <section
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrows move what is in it, as in any map
          tabIndex={0}
          aria-label={title ? `${t('widgets.map.region')}: ${title}` : t('widgets.map.region')}
          style={{ aspectRatio: frameShape(shape) }}
          className="relative w-full cursor-grab touch-none select-none overflow-clip rounded-xl border border-border-subtle bg-surface-raise active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          {...drag}
        >
          <div
            style={{
              left: `${layer.left}%`,
              top: `${layer.top}%`,
              width: `${layer.width}%`,
              height: `${layer.height}%`,
            }}
            className="absolute"
          >
            <Picture
              address={image}
              description={title}
              className="size-full max-w-none"
              onSize={(width, height) => setShape(width / height)}
            />
            {places.map(({ x, y, title: name }, index) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: two places may share a name; the list comes whole
                key={index}
                type="button"
                aria-label={name}
                aria-pressed={index === picked}
                title={name}
                // The map takes the pointer to be dragged: a pin has to be pressed all the same.
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setPicked(index)}
                // Reached with Tab, it may be outside the frame.
                onFocus={(event) =>
                  event.currentTarget.matches(':focus-visible') && setView((now) => ({ ...now, center: { x, y } }))
                }
                style={{ left: `${x}%`, top: `${y}%` }}
                className="group absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-pressed:z-10 aria-pressed:size-8"
              >
                <span
                  className={`flex items-center justify-center rounded-full border-2 border-popover bg-accent text-micro font-bold tabular-nums text-bg-surface shadow-md group-aria-pressed:size-full group-aria-pressed:text-xs ${isCrowded ? 'size-3.5' : 'size-full'}`}
                >
                  {(!isCrowded || index === picked) && index + 1}
                </span>
              </button>
            ))}
          </div>
        </section>
        <div className="absolute right-2 bottom-2 flex gap-1.5">
          <IconButton label={t('widgets.map.closer')} onClick={() => setView((now) => zoomed(now, STEP))}>
            <Plus size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('widgets.map.farther')} onClick={() => setView((now) => zoomed(now, 1 / STEP))}>
            <Minus size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('widgets.map.whole')} onClick={() => setView(viewOf([]))}>
            <Scan size={15} aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      {place && (
        <div aria-live="polite" className="min-w-0 break-words text-[13px] text-text-main">
          <p className="font-medium">
            {place.title}
            {place.kind && <span className="font-normal text-text-muted"> · {place.kind}</span>}
          </p>
          {place.detail && <p className="text-caption text-text-muted">{place.detail}</p>}
        </div>
      )}
      {places.length > 1 && (
        <ol className="max-h-32 min-w-0 overflow-y-auto">
          {places.map(({ title: name, kind }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: see the pins
            <li key={index}>
              <button
                type="button"
                aria-current={index === picked}
                onClick={() => pick(index)}
                className="flex w-full min-w-0 items-baseline gap-2 rounded-lg px-1.5 py-1 text-left text-[13px] text-text-main hover:bg-surface-raise focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus aria-[current=true]:bg-accent-soft"
              >
                <span className="w-4 shrink-0 text-right text-caption tabular-nums text-text-muted">{index + 1}</span>
                <span className="min-w-0 flex-1 break-words">{name}</span>
                <span className="shrink-0 text-caption text-text-muted">{kind}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
