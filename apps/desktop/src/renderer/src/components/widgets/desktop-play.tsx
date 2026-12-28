import { Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { countdownText, fieldText, listOf, textOf } from './widget-data'

type IconButtonProps = { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }

function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface-raise text-text-main transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40"
    >
      {children}
    </button>
  )
}

/** Runs against the clock of the computer: a window the system slowed down does not lose time. */
function useTimer(total: number) {
  const [left, setLeft] = useState(total * 1000)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  useEffect(() => {
    setLeft(total * 1000)
    setEndsAt(null)
  }, [total])
  useEffect(() => {
    if (endsAt === null) return
    const tick = () => {
      const rest = Math.max(0, endsAt - Date.now())
      setLeft(rest)
      if (rest === 0) setEndsAt(null)
    }
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [endsAt])
  return {
    seconds: Math.ceil(left / 1000),
    running: endsAt !== null,
    toggle: () => {
      if (endsAt === null) return setEndsAt(Date.now() + left)
      setLeft(Math.max(0, endsAt - Date.now()))
      setEndsAt(null)
    },
    reset: () => {
      setLeft(total * 1000)
      setEndsAt(null)
    },
  }
}

type TimerProps = { seconds?: number; label?: string; weight?: number }

const Timer = widgetComponent(
  desktopApi('Timer', { seconds: PROP.number }, { label: PROP.text }),
  ({ props }: { props: TimerProps }) => {
    const { t, locale } = useI18n()
    const { seconds, running, toggle, reset } = useTimer(props.seconds ?? 0)
    return (
      <div style={weightStyle(props.weight)} className="flex min-w-0 items-center gap-2">
        <div role="timer" aria-live="off" className="min-w-0 flex-1">
          {props.label && <p className="break-words text-caption text-text-muted">{props.label}</p>}
          <p className="text-2xl font-semibold tabular-nums text-text-main">
            {seconds > 0 ? countdownText(seconds, locale) : t('widgets.countdown.over')}
          </p>
        </div>
        <IconButton
          label={t(running ? 'widgets.timer.pause' : 'widgets.timer.start')}
          onClick={toggle}
          disabled={seconds === 0}
        >
          {running ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
        </IconButton>
        <IconButton label={t('widgets.timer.reset')} onClick={reset}>
          <RotateCcw size={15} aria-hidden="true" />
        </IconButton>
      </div>
    )
  },
)

type QuizProps = { question?: string; options?: unknown; answer?: string; why?: string; weight?: number }

const Quiz = widgetComponent(
  desktopApi('Quiz', { question: PROP.text, options: PROP.list, answer: PROP.text }, { why: PROP.text }),
  ({ props }: { props: QuizProps }) => {
    const { t } = useI18n()
    // Kept with its question: the next one in the same card starts unanswered.
    const [picked, setPicked] = useState<{ question?: string; option: string } | null>(null)
    const mine = picked && picked.question === props.question ? picked.option : null
    const answer = textOf(props.answer)
    const look = (option: string) => {
      if (mine === null) return 'border-border-subtle bg-surface-raise hover:border-border-strong'
      if (option === answer) return 'border-ok-rim bg-ok-soft'
      return option === mine ? 'border-danger-rim bg-danger-soft' : 'border-border-subtle opacity-60'
    }
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 space-y-2">
        <p className="break-words text-[13px] font-medium text-text-main">{props.question}</p>
        {listOf(props.options)
          .map(textOf)
          .map((option) => (
            <button
              key={option}
              type="button"
              disabled={mine !== null}
              onClick={() => setPicked({ question: props.question, option })}
              className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[13px] text-text-main transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${look(option)}`}
            >
              <span className="min-w-0 break-words">{option}</span>
              {mine !== null && option === answer && (
                <Check size={15} aria-hidden="true" className="shrink-0 text-ok" />
              )}
              {option === mine && option !== answer && (
                <X size={15} aria-hidden="true" className="shrink-0 text-danger" />
              )}
            </button>
          ))}
        <p role="status" className="break-words text-caption text-text-muted empty:hidden">
          {mine !== null && (
            <>
              <strong className={mine === answer ? 'text-ok' : 'text-danger'}>
                {mine === answer ? t('widgets.quiz.right') : `${t('widgets.quiz.wrong')} ${answer}`}
              </strong>
              {props.why && ` ${props.why}`}
            </>
          )}
        </p>
      </div>
    )
  },
)

type FlashcardsProps = { cards?: unknown; weight?: number }

const Flashcards = widgetComponent(
  desktopApi('Flashcards', { cards: PROP.list }),
  ({ props }: { props: FlashcardsProps }) => {
    const { t } = useI18n()
    const cards = listOf(props.cards)
    const [place, setPlace] = useState(0)
    const [open, setOpen] = useState(false)
    const current = Math.min(place, cards.length - 1)
    const go = (step: number) => {
      setPlace(current + step)
      setOpen(false)
    }
    return (
      <div style={weightStyle(props.weight)} className="min-w-0">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-h-28 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border-subtle bg-surface-raise p-3 text-center hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span aria-live="polite" className="max-w-full break-words text-lg font-semibold text-text-main">
            {fieldText(cards[current], open ? 'back' : 'front')}
          </span>
          <span className="text-caption text-text-muted">
            {open ? fieldText(cards[current], 'front') : t('widgets.cards.flip')}
          </span>
        </button>
        {cards.length > 1 && (
          <div className="mt-2 flex items-center justify-between">
            <IconButton label={t('widgets.cards.previous')} onClick={() => go(-1)} disabled={current === 0}>
              <ChevronLeft size={15} aria-hidden="true" />
            </IconButton>
            <span className="text-caption tabular-nums text-text-muted">
              {current + 1}/{cards.length}
            </span>
            <IconButton label={t('widgets.cards.next')} onClick={() => go(1)} disabled={current === cards.length - 1}>
              <ChevronRight size={15} aria-hidden="true" />
            </IconButton>
          </div>
        )}
      </div>
    )
  },
)

export const PLAY_COMPONENTS = [Timer, Quiz, Flashcards]
