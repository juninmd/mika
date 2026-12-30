import { toDisplayError, useCopyToClipboard } from '@mika/sdk-ui'
import { SPRING } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { Check, Copy, History, MessagesSquare, Pin, PinOff, X } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useTextOverflow } from '../hooks/useTextOverflow'
import { useTimeoutRef } from '../hooks/useTransientFlag'
import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'
import type { ActiveToolState, AppStatus } from './app/app-shell.types'
import { BubblePreviousMessages, usePreviousMessages } from './BubblePreviousMessages'
import { BubbleTimingFeedback } from './BubbleTimingFeedback'
import { FencedText } from './FencedText'
import { bubbleHideDelayMs } from './hud/bubble-timing'
import { emotionAccent } from './hud/emotion-accent'
import type { BubbleAnchor } from './hud/hud-layout'
import { ThinkingDots } from './SpeechThinkingDots'
import { SelfiePhotos } from './selfie/SelfiePhotos'
import { SPEECH_STATUS_DOT as STATUS_DOT, SPEECH_STATUS_LABELS as STATUS_LABELS } from './speech-status'

type SpeechBubbleProps = {
  status: AppStatus
  /** Decided by `bubbleVisibility` (hud/bubble-visibility.ts). */
  visible: boolean
  /** `app.chatBubbles`. Off, the bubble leaves the DOM instead of waiting there transparent. */
  enabled: boolean
  activeTool?: ActiveToolState
  onRetry?: () => void
  anchor: BubbleAnchor
  expression?: string
}

/** Height a photo beside her words takes from them (`SelfiePhotos`, small). */
const PHOTO_ROOM = 140

const ICON_BTN =
  'flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** Fades the bubble after a reading time proportional to its length — never mid-speech, under the pointer or pinned. */
function useBubbleAutoHide(
  status: AppStatus,
  text: string,
  visible: boolean,
  hovered: boolean,
  pinned: boolean,
  hasPhoto: boolean,
) {
  const shownAtRef = useRef(Date.now())
  const { set, clear } = useTimeoutRef()
  // Reading time counts from the last change of what is on screen: a new reply, the last streamed
  // chunk, or the bubble reappearing. The time she spends speaking an unchanged text counts too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `text` is trigger-only — a new text restarts the reading clock.
  useEffect(() => {
    if (visible) shownAtRef.current = Date.now()
  }, [visible, text])
  useEffect(() => {
    clear()
    if (!visible) return
    const shownForMs = Date.now() - shownAtRef.current
    const delay = bubbleHideDelayMs({ status, text, shownForMs, hovered, pinned, hasPhoto })
    if (delay !== null) set(() => useChatStore.getState().setBubbleVisible(false), delay)
  }, [status, text, visible, hovered, pinned, hasPhoto, set, clear])
}

/** Streaming reveal: only the newly arrived tail fades in, so a growing reply reads smoothly instead of jumping. */
function RevealText({ text, streaming }: { text: string; streaming: boolean }) {
  const shownRef = useRef(0)
  const prev = shownRef.current
  useEffect(() => {
    shownRef.current = text.length
  }, [text])
  if (/`|\*\*/.test(text)) return <FencedText content={text} compact />
  const split = streaming && prev > 0 && prev < text.length ? prev : text.length
  return (
    <>
      {text.slice(0, split)}
      {split < text.length && (
        <span key={split} className="hud-reveal">
          {text.slice(split)}
        </span>
      )}
    </>
  )
}

/** The bubble only has the room her pose leaves; the history panel has the whole height. */
function ReadAllButton() {
  const { t } = useI18n()
  return (
    <button
      type="button"
      onClick={() => useUIStore.getState().toggleOverlay('history')}
      className="mt-2 flex items-center gap-1 rounded-md px-1 py-0.5 text-caption font-semibold text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <History aria-hidden="true" className="size-3" />
      {t('shell.bubble.readAll')}
    </button>
  )
}

/** The view stays where the reader is: a long reply opens on its first line and streams in below. */
function BubbleText({ text, busy, maxHeight }: { text: string; busy: boolean; maxHeight: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useRef(text)
  // A different reply, not the same one growing, starts from its first line again.
  useEffect(() => {
    if (ref.current && !text.startsWith(shown.current)) ref.current.scrollTop = 0
    shown.current = text
  }, [text])
  const { clipped, below, onScroll } = useTextOverflow(ref, text)
  return (
    <>
      {/* `<div>`, not `<p>`: a fenced code block renders a `<div>` (CodeBlock), which would close the `<p>` early. */}
      <div
        ref={ref}
        onScroll={onScroll}
        // A clipped reply has to be scrollable from the keyboard.
        tabIndex={clipped ? 0 : undefined}
        className="hud-halo m-0 overflow-y-auto break-words text-sm leading-relaxed text-text-main [overflow-wrap:anywhere] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        style={{
          maxHeight,
          maskImage: below ? 'linear-gradient(to bottom, black calc(100% - 28px), transparent)' : undefined,
        }}
      >
        <RevealText text={text} streaming={busy} />
      </div>
      {clipped && !busy && <ReadAllButton />}
    </>
  )
}

function BubbleTail({ anchor }: { anchor: BubbleAnchor }) {
  // Drawn under the body, so only the outward half of the rotated square shows: a tail that points
  // at her mouth (side bubble) or her chin (bubble below).
  const style =
    anchor.side === 'right'
      ? { left: -5, top: anchor.tailOffset - 5 }
      : anchor.side === 'left'
        ? { right: -5, top: anchor.tailOffset - 5 }
        : { left: `calc(50% + ${anchor.tailOffset}px - 5px)`, top: -5 }
  return (
    <span aria-hidden="true" className="hud-glass-strong absolute h-2.5 w-2.5 rotate-45 rounded-[2px]" style={style} />
  )
}

function bubblePosition(anchor: BubbleAnchor) {
  if (anchor.side === 'below') return { left: anchor.x, top: anchor.y, transform: 'translateX(-50%)' }
  if (anchor.side === 'right') return { left: anchor.x, top: anchor.y }
  // A left-side bubble grows leftward from her head: anchor its right edge, not its left.
  return { right: `calc(100% - ${anchor.x + anchor.maxWidth}px)`, top: anchor.y }
}

type BubbleHeaderProps = {
  status: AppStatus
  text: string
  onDismiss: () => void
  pinned: boolean
  onTogglePin: () => void
  previousOpen: boolean
  /** False when nothing was said before this reply: no button for an empty list. */
  hasPrevious: boolean
  onTogglePrevious: () => void
}

function BubbleHeader(props: BubbleHeaderProps) {
  const { status, text, onDismiss, pinned, onTogglePin, previousOpen, hasPrevious, onTogglePrevious } = props
  // While the text is still arriving there is no finished reply to pin.
  const finished = status !== 'thinking' && status !== 'acting'
  const { t } = useI18n()
  const { copied, copy } = useCopyToClipboard()
  const handleCopy = useCallback(() => {
    copy(text).catch((err: unknown) => {
      useUIStore.getState().addNotification('error', toDisplayError(err, t('button.copyFailed')))
    })
  }, [text, copy, t])
  return (
    <div className="mb-1.5 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-micro font-semibold text-text-muted">
        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} aria-hidden="true" />
        {/* At rest the header names who is talking; "listening"/"idle" over her own reply read as nonsense. */}
        <span>{t(status === 'idle' || status === 'listening' ? 'shell.bubble.mika' : STATUS_LABELS[status])}</span>
      </div>
      {text && (
        <div className="-mr-1 flex shrink-0 items-center gap-0.5">
          {finished && hasPrevious && (
            <button
              type="button"
              onClick={onTogglePrevious}
              title={t('shell.bubble.previous')}
              aria-label={t('shell.bubble.previous')}
              aria-expanded={previousOpen}
              className={`${ICON_BTN} ${previousOpen ? 'bg-accent-soft text-accent' : ''}`}
            >
              <MessagesSquare className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          {finished && (
            <button
              type="button"
              onClick={onTogglePin}
              title={t(pinned ? 'shell.bubble.unpin' : 'shell.bubble.pin')}
              aria-label={t(pinned ? 'shell.bubble.unpin' : 'shell.bubble.pin')}
              className={`${ICON_BTN} ${pinned ? 'bg-accent-soft text-accent' : ''}`}
            >
              {pinned ? (
                <PinOff className="mm-swap h-3 w-3" aria-hidden="true" />
              ) : (
                <Pin className="mm-swap h-3 w-3" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? t('button.copied') : t('button.copy')}
            aria-label={copied ? t('button.copied') : t('button.copy')}
            className={ICON_BTN}
          >
            {copied ? (
              <Check className="mm-swap h-3 w-3 text-ok" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            title={t('button.close')}
            aria-label={t('button.close')}
            className={ICON_BTN}
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}

/** A toggle that belongs to one reply: the next one brings different text and starts with it off. */
function useReplyToggle(text: string) {
  const [onFor, setOnFor] = useState<string | null>(null)
  const on = onFor !== null && onFor === text
  return [on, () => setOnFor(on ? null : text)] as const
}

/** Her head sways and dances, and the bubble follows it; under the pointer it waits, so a click lands where it was aimed. */
function useStillWhile(held: boolean, anchor: BubbleAnchor): BubbleAnchor {
  const [still, setStill] = useState(anchor)
  if (!held && still !== anchor) setStill(anchor)
  return held ? still : anchor
}

function useMountedWhile(show: boolean): boolean {
  const { set, clear } = useTimeoutRef()
  const [mounted, setMounted] = useState(show)
  useEffect(() => {
    if (show) {
      clear()
      setMounted(true)
      return
    }
    set(() => setMounted(false), 400)
  }, [show, clear, set])
  return mounted
}

export const SpeechBubble = memo(function SpeechBubble({
  status,
  visible,
  enabled,
  activeTool,
  onRetry,
  anchor: liveAnchor,
  expression,
}: SpeechBubbleProps) {
  const { t } = useI18n()
  const bubbleText = useChatStore((s) => s.bubbleText)
  const bubbleVisible = useChatStore((s) => s.bubbleVisible)
  const photos = useChatStore((s) => s.bubblePhotos)
  const [hovered, setHovered] = useState(false)
  const anchor = useStillWhile(hovered && visible, liveAnchor)
  const [pinned, togglePin] = useReplyToggle(bubbleText)
  const [previousOpen, togglePrevious] = useReplyToggle(bubbleText)
  const previous = usePreviousMessages(bubbleText)

  const mounted = useMountedWhile(visible || (enabled && status !== 'idle'))
  useBubbleAutoHide(status, bubbleText, bubbleVisible, hovered, pinned, photos.length > 0)

  const handleDismiss = useCallback(() => useChatStore.getState().setBubbleVisible(false), [])

  if (!mounted) return null

  const accent = emotionAccent(expression)
  const busy = status === 'thinking' || status === 'acting'
  const textRoom = anchor.maxHeight - 56 - (photos.length > 0 ? PHOTO_ROOM : 0)
  const showDots = busy && (!bubbleText || status === 'acting')
  return (
    <div aria-live="polite" aria-atomic="true" className="pointer-events-none absolute" style={bubblePosition(anchor)}>
      <motion.div
        initial={false}
        // Faded but still mounted (she is listening): its buttons must not take Tab or a click.
        inert={!visible}
        animate={visible ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
        transition={SPRING.soft}
        style={{ transformOrigin: { right: 'left top', left: 'right top', below: 'center top' }[anchor.side] }}
        className={`relative ${visible ? 'pointer-events-auto' : 'pointer-events-none'}`}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
      >
        <BubbleTail anchor={anchor} />
        <div
          className="hud-glass-strong relative overflow-hidden rounded-2xl px-3.5 pb-3 pt-2.5"
          style={{ width: 'max-content', maxWidth: anchor.maxWidth, minWidth: Math.min(160, anchor.maxWidth) }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-3 top-0 h-[2px] rounded-full"
            style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
          />
          <BubbleHeader
            status={status}
            text={bubbleText}
            onDismiss={handleDismiss}
            pinned={pinned}
            onTogglePin={togglePin}
            previousOpen={previousOpen}
            hasPrevious={previous.length > 0}
            onTogglePrevious={togglePrevious}
          />
          {/* Opens on a click, never on hover: what is under the pointer must not move. */}
          {previousOpen && !busy && <BubblePreviousMessages messages={previous} />}

          <SelfiePhotos addresses={photos} size="small" />
          {bubbleText && <BubbleText text={bubbleText} busy={busy} maxHeight={Math.max(64, textRoom)} />}
          <BubbleTimingFeedback key={bubbleText} busy={busy} />
          {showDots && <ThinkingDots activeTool={activeTool} />}

          {status === 'error' && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2.5 min-h-8 rounded-lg border border-danger-rim bg-danger-soft px-3.5 py-1.5 text-caption font-bold text-danger transition hover:bg-danger hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t('button.retry')}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  )
})
