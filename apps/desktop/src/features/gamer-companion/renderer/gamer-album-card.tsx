import { AuroraField } from '@mika/sdk-ui/settings'
import { Loader2, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import type { AlbumMoment } from './album-export'

const BTN =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-caption font-semibold transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** One album card: what happened, and a caption the user writes or asks Mika for. */
export function AlbumCard({
  t,
  moment,
  kindLabel,
  dateLabel,
  busy,
  onCaption,
  onNarrate,
  onRemove,
}: {
  t: Translate
  moment: AlbumMoment
  kindLabel: string
  dateLabel: string
  busy: boolean
  onCaption: (caption: string) => void
  onNarrate: () => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState(moment.caption)
  useEffect(() => setDraft(moment.caption), [moment.caption])

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-surface-raise/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-text-main">{moment.gameName}</p>
          <p className="text-micro uppercase tracking-[0.12em] text-accent">
            {kindLabel} · {dateLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('settings.gamerCompanion.album.remove', { game: moment.gameName })}
          className={`${BTN} border-border-subtle bg-surface-raise text-text-muted hover:border-danger-rim hover:bg-danger-soft hover:text-danger`}
        >
          <Trash2 size={13} aria-hidden="true" />
        </button>
      </div>
      <p className="text-caption text-text-muted">{moment.description}</p>
      <AuroraField
        label={t('settings.gamerCompanion.album.caption')}
        value={draft}
        onChange={setDraft}
        onCommit={() => draft !== moment.caption && onCaption(draft)}
        placeholder={t('settings.gamerCompanion.album.captionPlaceholder')}
      />
      <button
        type="button"
        disabled={busy}
        onClick={onNarrate}
        className={`${BTN} self-start border-accent-rim bg-accent-soft text-accent hover:bg-accent/20`}
      >
        {busy ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles size={13} aria-hidden="true" />
        )}
        {t('settings.gamerCompanion.album.narrate')}
      </button>
    </li>
  )
}
