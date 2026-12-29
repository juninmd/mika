import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { memo, type RefObject, useCallback, useRef } from 'react'
import { useEmoteShelf } from '../../hooks/useEmoteShelf'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useI18n } from '../../hooks/useI18n'
import { type Emote, type EmoteId, emoteLabel } from '../../lib/emote-catalog'
import { layerStyle } from '../../lib/layer-styles'
import { EmoteDial } from './EmoteDial'
import { EmoteFinder } from './EmoteFinder'
import { useEmotePages } from './use-emote-pages'
import { useEmoteWheelInput } from './use-emote-wheel-input'

interface EmoteWheelProps {
  isOpen: boolean
  /** True while the key that opened the wheel is still down: letting it go plays the aimed emote. */
  releaseToPlay: RefObject<boolean>
  onClose: () => void
  onPlay: (id: EmoteId) => void
}

function WheelHub({
  title,
  activeEmote,
  onTurn,
}: {
  title: string
  activeEmote?: Emote
  onTurn: (step: number) => void
}) {
  const { t } = useI18n()
  const arrow =
    'rounded-full p-1 text-text-muted transition hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
  return (
    <div className="absolute left-1/2 top-1/2 flex h-[34%] w-[34%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full border border-border-subtle bg-bg-surface text-center shadow-xl">
      <span className="text-micro font-semibold text-accent">{title}</span>
      <span aria-live="polite" className="px-3 text-caption font-bold leading-tight text-text-main">
        {activeEmote ? emoteLabel(activeEmote, t) : t('shell.emotes.title')}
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
  const searchRef = useRef<HTMLDivElement>(null)
  const trapTab = useFocusTrap(dialogRef)
  const { shelf, isFull, toggle, remember } = useEmoteShelf()
  const pages = useEmotePages({ isOpen, shelf })
  const play = useCallback(
    (id: EmoteId) => {
      remember(id)
      onPlay(id)
    },
    [remember, onPlay],
  )
  const input = useEmoteWheelInput({
    isOpen,
    releaseToPlay,
    dialRef,
    dialogRef,
    searchRef,
    pages,
    onClose,
    onPlay: play,
    onFavorite: toggle,
  })
  const { active } = input
  const { emotes } = pages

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
          onContextMenu={(e) => {
            e.preventDefault()
            input.star()
          }}
        >
          {/* However many rows of tabs there are, the wheel takes the height that is left. */}
          <div className="flex min-h-0 w-full shrink basis-[27rem] items-center justify-center [container-type:size]">
            <motion.div
              ref={dialRef}
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              transition={{ type: 'spring', damping: 24, stiffness: 420 }}
              className="relative aspect-square w-[min(27rem,88cqw,100cqh)]"
            >
              <EmoteDial
                emotes={emotes}
                active={active}
                favorites={shelf.favorites}
                onFocus={input.setActive}
                onPlay={input.playSlice}
              />
              <WheelHub
                title={pages.title}
                activeEmote={active === null ? undefined : emotes[active]}
                onTurn={input.turnPage}
              />
            </motion.div>
          </div>
          <EmoteFinder pages={pages} searchRef={searchRef} isFull={isFull} />
        </motion.div>
      )}
    </AnimatePresence>
  )
})
