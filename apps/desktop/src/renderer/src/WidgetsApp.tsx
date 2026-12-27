import { A2uiSurface } from '@a2ui/react'
import { X } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { useWidgetSurfaces, type WidgetSurface } from './components/widgets/use-widget-surfaces'
import { useI18n } from './hooks/useI18n'
import { useTheme } from './hooks/useTheme'
import { getElectronApi } from './lib/shell-api'

/** The window of the desktop cards: transparent, as tall as what is in it (`modules/widgets/window.rs`). */
export function WidgetsApp() {
  useTheme()
  const { t } = useI18n()
  const surfaces = useWidgetSurfaces()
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

  return (
    <main ref={listRef} aria-label={t('widgets.region')} className="flex flex-col gap-2 p-2">
      {surfaces.map((surface) => (
        <WidgetCard key={surface.id} surface={surface} />
      ))}
    </main>
  )
}

function WidgetCard({ surface }: { surface: WidgetSurface }) {
  const { t } = useI18n()
  return (
    <section
      data-widget={surface.id}
      aria-live="polite"
      className="relative rounded-2xl border border-border-subtle bg-popover p-4 shadow-lg animate-in fade-in motion-reduce:animate-none"
    >
      <button
        type="button"
        aria-label={t('widgets.dismiss')}
        title={t('widgets.dismiss')}
        onClick={() => void getElectronApi().runtime.dismissWidget(surface.id)}
        className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-border-subtle bg-popover text-text-muted hover:border-border-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <X size={12} aria-hidden="true" />
      </button>
      {/* Same object, two zod majors on paper: see `widget-component.ts`. */}
      <A2uiSurface surface={surface as unknown as Parameters<typeof A2uiSurface>[0]['surface']} />
    </section>
  )
}
