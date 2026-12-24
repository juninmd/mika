import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { memo, type RefObject, useRef } from 'react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useI18n } from '../../hooks/useI18n'
import { EMOTE_PAGES, type Emote, type EmoteId } from '../../lib/emote-catalog'
import { layerStyle } from '../../lib/layer-styles'
import { sliceCenter, slicePath } from '../../lib/radial-wheel'
import { EmoteIcon } from './emote-icons'
import { useEmoteWheelInput } from './use-emote-wheel-input'

interface EmoteWheelProps {
  isOpen: boolean
  /** True while the key that opened the wheel is still down: letting it go plays the aimed emote. */
  releaseToPlay: RefObject<boolean>
  onClose: () => void
  onPlay: (id: EmoteId) => void
}

function SliceButton({
  emote,
  index,
  count,
  active,
  onFocus,
  onPlay,
}: {
  emote: Emote
  index: number
  count: number
  active: boolean
  onFocus: () => void
  onPlay: () => void
}) {
  const { t } = useI18n()
  const { x, y } = sliceCenter(index, count)
  return (
    <button
      type="button"
      data-slice={index}
      data-testid={`emote-${emote.id}`}
      aria-label={t(emote.labelKey)}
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
      <EmoteIcon id={emote.id} />
      <span className="text-center text-micro font-semibold leading-tight">{t(emote.labelKey)}</span>
    </button>
  )
}

function WheelHub({
  page,
  activeEmote,
  onTurn,
}: {
  page: number
  activeEmote?: Emote
  onTurn: (step: number) => void
}) {
  const { t } = useI18n()
  const arrow =
    'rounded-full p-1 text-text-muted transition hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
  return (
    <div className="absolute left-1/2 top-1/2 flex h-[34%] w-[34%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full border border-border-subtle bg-bg-surface text-center shadow-xl">
      <span className="text-micro font-semibold text-accent">{t(EMOTE_PAGES[page].titleKey)}</span>
      <span aria-live="polite" className="px-3 text-caption font-bold leading-tight text-text-main">
        {activeEmote ? t(activeEmote.labelKey) : t('shell.emotes.title')}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={t('shell.emotes.prevPage')}
          data-testid="emote-prev-page"
          className={arrow}
          onClick={() => onTurn(-1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className="text-micro tabular-nums text-text-muted">
          {page + 1}/{EMOTE_PAGES.length}
        </span>
        <button
          type="button"
          aria-label={t('shell.emotes.nextPage')}
          data-testid="emote-next-page"
          className={arrow}
          onClick={() => onTurn(1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export const EmoteWheel = memo(function EmoteWheel({ isOpen, releaseToPlay, onClose, onPlay }: EmoteWheelProps) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDivElement>(null)
  const dialRef = useRef<HTMLDivElement>(null)
  const trapTab = useFocusTrap(dialogRef)
  const input = useEmoteWheelInput({ isOpen, releaseToPlay, dialRef, dialogRef, onClose, onPlay })
  const { page, active } = input
  const emotes: readonly Emote[] = EMOTE_PAGES[page].emotes

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('shell.emotes.title')}
          data-testid="emote-wheel"
          tabIndex={-1}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="electron-no-drag pointer-events-auto fixed inset-0 flex flex-col items-center justify-center gap-3 bg-black/40 outline-none"
          style={layerStyle('overlay')}
          onKeyDown={trapTab}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={input.aim}
          onClick={input.click}
          onWheel={input.scroll}
          onContextMenu={(e) => e.preventDefault()}
        >
          <motion.div
            ref={dialRef}
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.9 }}
            transition={{ type: 'spring', damping: 24, stiffness: 420 }}
            className="relative aspect-square w-[min(27rem,88vmin)]"
          >
            <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-2xl">
              {emotes.map((emote, i) => (
                <path
                  key={emote.id}
                  d={slicePath(i, emotes.length)}
                  strokeWidth="0.4"
                  className={`transition-colors duration-150 ${
                    active === i ? 'fill-accent stroke-accent-rim' : 'fill-bg-surface/90 stroke-border-subtle'
                  }`}
                />
              ))}
            </svg>
            {emotes.map((emote, i) => (
              <SliceButton
                key={emote.id}
                emote={emote}
                index={i}
                count={emotes.length}
                active={active === i}
                onFocus={() => input.setActive(i)}
                onPlay={() => input.playSlice(i)}
              />
            ))}
            <WheelHub page={page} activeEmote={active === null ? undefined : emotes[active]} onTurn={input.turnPage} />
          </motion.div>
          <p className="rounded-full bg-bg-surface/90 px-3 py-1 text-micro text-text-muted">{t('shell.emotes.hint')}</p>
        </motion.div>
      )}
    </AnimatePresence>
  )
})
