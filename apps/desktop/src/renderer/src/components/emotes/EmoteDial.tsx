import { Star } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { type Emote, type EmoteId, emoteLabel } from '../../lib/emote-catalog'
import { WHEEL_SLOTS } from '../../lib/emote-shelf'
import { sliceCenter, slicePath } from '../../lib/radial-wheel'
import { EmoteIcon } from './emote-icons'

const SLOTS = Array.from({ length: WHEEL_SLOTS }, (_, slot) => slot)

function SliceButton({
  emote,
  index,
  active,
  favorite,
  onFocus,
  onPlay,
}: {
  emote: Emote
  index: number
  active: boolean
  favorite: boolean
  onFocus: () => void
  onPlay: () => void
}) {
  const { t } = useI18n()
  const label = emoteLabel(emote, t)
  const { x, y } = sliceCenter(index, WHEEL_SLOTS)
  return (
    <button
      type="button"
      data-slice={index}
      data-testid={`emote-${emote.id}`}
      aria-label={favorite ? `${label}, ${t('shell.emotes.favorite')}` : label}
      aria-keyshortcuts="F"
      onFocus={onFocus}
      onClick={(e) => {
        e.stopPropagation()
        onPlay()
      }}
      className={`absolute flex w-[22%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-xl py-1 transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        active ? 'scale-110 text-bg-surface' : 'text-text-main'
      }`}
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <span className="relative">
        <EmoteIcon id={emote.id} />
        {favorite && (
          <Star
            size={12}
            aria-hidden="true"
            className={`absolute -right-3 -top-1 fill-current ${active ? '' : 'text-accent'}`}
          />
        )}
      </span>
      <span className="text-center text-micro font-semibold leading-tight">{label}</span>
    </button>
  )
}

function sliceStyle(filled: boolean, active: boolean): string {
  if (!filled) return 'fill-bg-surface/50 stroke-border-subtle'
  return active ? 'fill-accent stroke-accent-rim' : 'fill-bg-surface/90 stroke-border-subtle'
}

interface EmoteDialProps {
  emotes: readonly Emote[]
  active: number | null
  favorites: readonly EmoteId[]
  onFocus: (slot: number) => void
  onPlay: (slot: number) => void
}

/** The pie itself. Always eight slots, so a slice keeps its place however few emotes the page has. */
export function EmoteDial({ emotes, active, favorites, onFocus, onPlay }: EmoteDialProps) {
  return (
    <>
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-2xl">
        {SLOTS.map((slot) => (
          <path
            key={slot}
            d={slicePath(slot, WHEEL_SLOTS)}
            strokeWidth="0.4"
            className={`transition-colors duration-150 ${sliceStyle(slot < emotes.length, active === slot)}`}
          />
        ))}
      </svg>
      {emotes.map((emote, slot) => (
        <SliceButton
          key={emote.id}
          emote={emote}
          index={slot}
          active={active === slot}
          favorite={favorites.includes(emote.id)}
          onFocus={() => onFocus(slot)}
          onPlay={() => onPlay(slot)}
        />
      ))}
    </>
  )
}
