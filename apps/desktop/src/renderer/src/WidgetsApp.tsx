import { A2uiSurface } from '@a2ui/react'
import { Pin, PinOff, X } from 'lucide-react'
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { LeavingBar } from './components/widgets/LeavingBar'
import { OriginLine } from './components/widgets/OriginLine'
import { useWidgetSurfaces, type WidgetCard as WidgetCardProps } from './components/widgets/use-widget-surfaces'
import { useI18n } from './hooks/useI18n'
import { useTheme } from './hooks/useTheme'
import { getElectronApi } from './lib/shell-api'

/** The window of the desktop cards: transparent, as tall as what is in it (`modules/widgets/window.rs`). */
export function WidgetsApp() {
  useTheme()
  const { t } = useI18n()
  const cards = useWidgetSurfaces()
  const listRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const fit = () => void getElectronApi().runtime.resizeWidgets(Math.ceil(list.getBoundingClientRect().height))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(list)
    return () => observer.disconnect()
  }, [])

  // More room on the right: on Linux the scroll bar floats over the page, and over the close buttons.
  return (
    <main ref={listRef} aria-label={t('widgets.region')} className="flex flex-col gap-2 py-2 pl-2 pr-5">
      {cards.map((card) => (
        <WidgetCard key={card.surface.id} {...card} />
      ))}
    </main>
  )
}

const TOUCHED = ['pointermove', 'wheel', 'keydown'] as const

/**
 * A new card is the last one, out of sight when they do not all fit. Its content arrives in parts, so it
 * is followed as it grows, until the owner does something in the window.
 */
function useSeenWhenNew(cardRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const card = cardRef.current
    if (!card) return
    const observer = new ResizeObserver(() => {
      card.scrollIntoView({ block: 'nearest' })
    })
    const leave = () => observer.disconnect()
    observer.observe(card)
    for (const event of TOUCHED) window.addEventListener(event, leave, { once: true })
    return () => {
      leave()
      for (const event of TOUCHED) window.removeEventListener(event, leave)
    }
  }, [cardRef])
}

const READING = ['pointerenter', 'pointerleave', 'focusin', 'focusout'] as const

/**
 * A card does not leave under the pointer or with the keyboard on it. A button keeps the focus after a
 * click, so focus counts only while it shows.
 */
function useHeldWhileRead(cardRef: RefObject<HTMLElement | null>, id: string) {
  useEffect(() => {
    const card = cardRef.current
    if (!card) return
    // One at a time, each with what is true when it goes: a "left" that overtook its "entered" would hold
    // the card with nobody on it. The first one is for a window that reloaded under the pointer.
    let last: Promise<unknown> = Promise.resolve()
    const tell = () => {
      const send = () => getElectronApi().runtime.holdWidget(id, card.matches(':hover, :has(:focus-visible)'))
      last = last.then(send, send)
    }
    tell()
    for (const event of READING) card.addEventListener(event, tell)
    return () => {
      for (const event of READING) card.removeEventListener(event, tell)
    }
  }, [cardRef, id])
}

const CARD_BUTTON =
  'flex size-6 items-center justify-center rounded-full border border-border-subtle bg-popover text-text-muted hover:border-border-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function WidgetCard({ surface, leaving, origin, pinned }: WidgetCardProps) {
  const { t } = useI18n()
  const cardRef = useRef<HTMLElement>(null)
  useSeenWhenNew(cardRef)
  useHeldWhileRead(cardRef, surface.id)
  return (
    <section
      ref={cardRef}
      data-widget={surface.id}
      data-pinned={pinned ? '' : undefined}
      aria-live="polite"
      className="relative rounded-2xl border border-border-subtle bg-popover p-4 shadow-lg animate-in fade-in motion-reduce:animate-none"
    >
      <div className="absolute -right-1.5 -top-1.5 flex gap-1">
        <button
          type="button"
          aria-label={t(pinned ? 'widgets.unpin' : 'widgets.pin')}
          title={t(pinned ? 'widgets.unpin' : 'widgets.pin')}
          onClick={() => void getElectronApi().runtime.pinWidget(surface.id, !pinned)}
          className={`${CARD_BUTTON} ${pinned ? 'bg-accent-soft text-accent' : ''}`}
        >
          {pinned ? <PinOff size={12} aria-hidden="true" /> : <Pin size={12} aria-hidden="true" />}
        </button>
        <button
          type="button"
          aria-label={t('widgets.dismiss')}
          title={t('widgets.dismiss')}
          onClick={() => void getElectronApi().runtime.dismissWidget(surface.id)}
          className={CARD_BUTTON}
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>
      {/* Same object, two zod majors on paper: see `widget-component.ts`. */}
      <A2uiSurface surface={surface as unknown as Parameters<typeof A2uiSurface>[0]['surface']} />
      {origin && <OriginLine {...origin} />}
      {!pinned && leaving && <LeavingBar {...leaving} />}
    </section>
  )
}
