import { toDisplayError } from '@mika/sdk-ui'
import { GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { Map as MapIcon, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { callPluginRpc } from '../../../renderer/src/lib/plugin-rpc'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { buildJourney, type DiscoveredPlace, type JourneyStop } from './discoveries-journey'
import { DiscoveryStop } from './gamer-discovery-stop'

const PLUGIN_ID = 'mika.gamer-companion'

type DiscoveredGame = { game: string; places: number; lastAt: string }

const CHIP =
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-caption font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function useDiscoveries(t: Translate) {
  const [games, setGames] = useState<DiscoveredGame[] | null>(null)
  const [game, setGame] = useState<string | null>(null)
  const [stops, setStops] = useState<JourneyStop[]>([])
  const [error, setError] = useState<string | null>(null)

  const loadGames = useCallback(async () => {
    try {
      const list = (await callPluginRpc<DiscoveredGame[]>(getElectronApi(), PLUGIN_ID, 'discoveries:games')) ?? []
      setGames(list)
      setGame((current) => (current && list.some((g) => g.game === current) ? current : (list[0]?.game ?? null)))
      setError(null)
    } catch (err) {
      setError(toDisplayError(err, t('settings.gamerCompanion.discoveries.error')))
    }
  }, [t])

  useEffect(() => {
    void loadGames()
  }, [loadGames])

  useEffect(() => {
    if (!game) return setStops([])
    let alive = true
    callPluginRpc<DiscoveredPlace[]>(getElectronApi(), PLUGIN_ID, 'discoveries:list', { game })
      .then((places) => alive && setStops(buildJourney(places ?? [])))
      .catch((err) => alive && setError(toDisplayError(err, t('settings.gamerCompanion.discoveries.error'))))
    return () => {
      alive = false
    }
  }, [game, t])

  return { games, game, setGame, stops, error, refresh: loadGames }
}

/** Roadmap #2: the places Mika registered (`game_knowledge` → `game_locations`), never a walkthrough. */
export function GamerDiscoveriesMap({ t }: { t: Translate }) {
  const { games, game, setGame, stops, error, refresh } = useDiscoveries(t)
  const [focused, setFocused] = useState<string | null>(null)

  const goTo = (id: string) => {
    setFocused(id)
    document.getElementById(`discovery-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  return (
    <GlassCard span="full" data-testid="discoveries-map">
      <div className="mb-3 flex items-start justify-between gap-3">
        <SectionHeader
          title={t('settings.gamerCompanion.discoveries.title')}
          description={t('settings.gamerCompanion.discoveries.description')}
        />
        <button
          type="button"
          onClick={() => void refresh()}
          aria-label={t('settings.gamerCompanion.discoveries.refresh')}
          className="shrink-0 rounded-lg border border-border-subtle bg-surface-raise p-1.5 text-text-muted transition hover:border-border-strong hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <RefreshCw size={12} aria-hidden="true" />
        </button>
      </div>
      {error && <p className="mb-2 text-caption text-danger">{error}</p>}
      {games?.length === 0 && (
        <p className="flex items-center gap-2 text-caption text-text-muted">
          <MapIcon size={14} aria-hidden="true" />
          {t('settings.gamerCompanion.discoveries.empty')}
        </p>
      )}
      {games && games.length > 0 && (
        <div
          className="mb-4 flex flex-wrap gap-2"
          role="tablist"
          aria-label={t('settings.gamerCompanion.discoveries.game')}
        >
          {games.map((g) => (
            <button
              key={g.game}
              type="button"
              role="tab"
              aria-selected={g.game === game}
              onClick={() => setGame(g.game)}
              className={`${CHIP} ${g.game === game ? 'border-accent-rim bg-accent-soft text-accent' : 'border-border-subtle bg-surface-raise text-text-muted hover:text-text-main'}`}
            >
              {g.game}
              <span className="text-micro opacity-80">
                {t('settings.gamerCompanion.discoveries.places', { count: g.places })}
              </span>
            </button>
          ))}
        </div>
      )}
      {stops.length > 0 && (
        <ol className="mm-stagger relative space-y-3 border-l border-border-subtle pl-5">
          {stops.map((stop) => (
            <DiscoveryStop key={stop.id} t={t} stop={stop} focused={stop.id === focused} onGo={goTo} />
          ))}
        </ol>
      )}
    </GlassCard>
  )
}
