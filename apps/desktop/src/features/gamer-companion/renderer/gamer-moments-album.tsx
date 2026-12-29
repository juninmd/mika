import type { TranslationDict } from '@mika/sdk/i18n'
import { toDisplayError } from '@mika/sdk-ui'
import { GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { BookHeart, Download, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { downloadBlobAs } from '../../../renderer/src/lib/download-blob'
import { callPluginRpc } from '../../../renderer/src/lib/plugin-rpc'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { type AlbumMoment, albumToMarkdown, type PickableEvent, pickableEvents } from './album-export'
import { AlbumCard } from './gamer-album-card'

const PLUGIN_ID = 'mika.gamer-companion'
const PICK_LIMIT = 6
const KINDS = [
  'cutscene',
  'combat',
  'exploration',
  'dialogue',
  'death',
  'achievement',
  'screenshot',
  'victory',
  'defeat',
]

type Session = Parameters<typeof pickableEvents>[0][number]
const rpc = <T,>(method: string, args?: unknown) => callPluginRpc<T>(getElectronApi(), PLUGIN_ID, method, args)

function useAlbum(t: Translate) {
  const [album, setAlbum] = useState<AlbumMoment[]>([])
  const [pickable, setPickable] = useState<PickableEvent[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [moments, current, recent] = await Promise.all([
        rpc<AlbumMoment[]>('album:list'),
        rpc<Session | null>('session-current'),
        rpc<Session[]>('session-list', { limit: 5 }),
      ])
      const sessions = [...(current ? [current] : []), ...(recent ?? []).filter((s) => s.id !== current?.id)]
      setAlbum(moments ?? [])
      setPickable(pickableEvents(sessions, moments ?? [], PICK_LIMIT))
      setError(null)
    } catch (err) {
      setError(toDisplayError(err, t('settings.gamerCompanion.album.error')))
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (key: string, call: () => Promise<unknown>) => {
    setBusy(key)
    try {
      await call()
      await load()
    } catch (err) {
      setError(toDisplayError(err, t('settings.gamerCompanion.album.error')))
    } finally {
      setBusy(null)
    }
  }
  return { album, pickable, busy, error, run }
}

/** Roadmap #10: moments the user picks from recent sessions become local cards (`album.rs`), exportable as Markdown. */
export function GamerMomentsAlbum({ t, locale }: { t: Translate; locale: string }) {
  const { album, pickable, busy, error, run } = useAlbum(t)
  const kind = (k: string) =>
    KINDS.includes(k) ? t(`settings.gamerCompanion.album.kind.${k}` as keyof TranslationDict) : k
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const exportAlbum = () => {
    const md = albumToMarkdown(album, { title: t('settings.gamerCompanion.album.title'), kind, date })
    downloadBlobAs(new Blob([md], { type: 'text/markdown' }), 'mika-album.md')
  }

  return (
    <GlassCard span="full" data-testid="moments-album">
      <div className="mb-3 flex items-start justify-between gap-3">
        <SectionHeader
          title={t('settings.gamerCompanion.album.title')}
          description={t('settings.gamerCompanion.album.description')}
        />
        <button
          type="button"
          disabled={album.length === 0}
          onClick={exportAlbum}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 text-caption font-semibold text-text-muted transition hover:text-text-main disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Download size={13} aria-hidden="true" />
          {t('settings.gamerCompanion.album.export')}
        </button>
      </div>
      {error && <p className="mb-2 text-caption text-danger">{error}</p>}
      <p className="mb-2 text-caption uppercase tracking-[0.12em] text-text-muted">
        {t('settings.gamerCompanion.album.recent')}
      </p>
      {pickable.length === 0 ? (
        <p className="mb-4 text-caption text-text-subtle">{t('settings.gamerCompanion.album.noRecent')}</p>
      ) : (
        <ul className="mm-stagger mb-4 grid gap-2 md:grid-cols-2">
          {pickable.map((e) => (
            <li
              key={`${e.sessionId}-${e.index}`}
              className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-raise/40 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-text-main">{e.description}</p>
                <p className="truncate text-caption text-text-muted">
                  {e.gameName} · {kind(e.kind)} · {date(e.timestamp)}
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(`add-${e.sessionId}-${e.index}`, () =>
                    rpc('album:add', { sessionId: e.sessionId, index: e.index }),
                  )
                }
                aria-label={t('settings.gamerCompanion.album.save', { moment: e.description })}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-rim bg-accent-soft text-accent transition hover:bg-accent/20 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {album.length === 0 ? (
        <p className="flex items-center gap-2 text-caption text-text-muted">
          <BookHeart size={14} aria-hidden="true" />
          {t('settings.gamerCompanion.album.empty')}
        </p>
      ) : (
        <ul className="mm-stagger grid gap-3 md:grid-cols-2">
          {album.map((m) => (
            <AlbumCard
              key={m.id}
              t={t}
              moment={m}
              kindLabel={kind(m.kind)}
              dateLabel={date(m.happenedAt)}
              busy={busy === `narrate-${m.id}`}
              onCaption={(caption) => void run(`caption-${m.id}`, () => rpc('album:caption', { id: m.id, caption }))}
              onNarrate={() => void run(`narrate-${m.id}`, () => rpc('album:narrate', { id: m.id }))}
              onRemove={() => void run(`remove-${m.id}`, () => rpc('album:remove', { id: m.id }))}
            />
          ))}
        </ul>
      )}
    </GlassCard>
  )
}
