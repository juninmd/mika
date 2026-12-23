import { ArrowRight, Package } from 'lucide-react'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import type { JourneyStop } from './discoveries-journey'

const TAG = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-micro font-semibold'

/** One place on the journey: a path to a registered place jumps there; an unvisited one stays a dashed tag. */
export function DiscoveryStop({
  t,
  stop,
  focused,
  onGo,
}: {
  t: Translate
  stop: JourneyStop
  focused: boolean
  onGo: (id: string) => void
}) {
  return (
    <li
      id={`discovery-${stop.id}`}
      className={`relative rounded-xl border px-3 py-2.5 transition ${focused ? 'border-accent-rim bg-accent-soft' : 'border-border-subtle bg-surface-raise/40'}`}
    >
      <span className="absolute -left-[31px] top-2.5 flex h-5 w-5 items-center justify-center rounded-full border border-accent-rim bg-surface-sunken text-micro font-bold text-accent">
        {stop.step}
      </span>
      <p className="text-xs font-bold text-text-main">{stop.name}</p>
      {stop.description && <p className="mt-0.5 text-caption text-text-muted">{stop.description}</p>}
      {stop.notes && <p className="mt-0.5 text-caption italic text-text-subtle">{stop.notes}</p>}
      {stop.items.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-micro uppercase tracking-[0.12em] text-text-subtle">
            {t('settings.gamerCompanion.discoveries.items')}
          </span>
          {stop.items.map((item) => (
            <span key={item} className={`${TAG} border-warn-rim bg-warn-soft text-warn`}>
              <Package size={10} aria-hidden="true" />
              {item}
            </span>
          ))}
        </div>
      )}
      {stop.links.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-micro uppercase tracking-[0.12em] text-text-subtle">
            {t('settings.gamerCompanion.discoveries.paths')}
          </span>
          {stop.links.map((link) =>
            link.placeId ? (
              <button
                key={link.name}
                type="button"
                onClick={() => onGo(link.placeId as string)}
                aria-label={t('settings.gamerCompanion.discoveries.goTo', { place: link.name })}
                className={`${TAG} border-accent-rim bg-accent-soft text-accent hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
              >
                <ArrowRight size={10} aria-hidden="true" />
                {link.name}
              </button>
            ) : (
              <span key={link.name} className={`${TAG} border-dashed border-border-strong text-text-subtle`}>
                {link.name} · {t('settings.gamerCompanion.discoveries.unvisited')}
              </span>
            ),
          )}
        </div>
      )}
    </li>
  )
}
