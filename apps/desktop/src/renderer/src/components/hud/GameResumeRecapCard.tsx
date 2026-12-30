import { MessageCircle, X } from 'lucide-react'
import { memo } from 'react'
import { useGameResumeRecap } from '../../hooks/useGameResumeRecap'
import { useI18n } from '../../hooks/useI18n'
import type { GameResumeRecap } from './game-recap'
import type { HudRect } from './hud-layout'

type Props = {
  recap: GameResumeRecap
  anchor: HudRect
  onAsk: (question: string) => void
  onDismiss: () => void
}

/** Compact recap strip under the game chip: stored session data + one-click ask to Mika. */
export const GameResumeRecapCard = memo(function GameResumeRecapCard({ recap, anchor, onAsk, onDismiss }: Props) {
  const { t } = useI18n()
  return (
    <section
      aria-label={t('shell.game.recap.aria', { game: recap.game })}
      data-testid="game-resume-recap"
      className="hud-glass-strong hud-reveal pointer-events-auto absolute flex flex-col gap-1.5 overflow-hidden rounded-2xl p-2.5 text-text-main shadow-lg"
      style={{
        left: anchor.x,
        top: anchor.y,
        width: anchor.width,
        maxHeight: anchor.height,
        zIndex: 'var(--layer-hud)',
      }}
    >
      <header className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-caption font-semibold text-text-main">
          {t('shell.game.recap.title')}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('shell.game.recap.dismiss')}
          title={t('shell.game.recap.dismiss')}
          className="-mr-1 rounded p-1 text-text-muted transition-colors hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      </header>
      <p
        className={`${recap.places.length > 0 ? 'line-clamp-2' : 'line-clamp-3'} text-caption leading-snug text-text-main`}
      >
        {recap.summary}
      </p>
      {recap.places.length > 0 && (
        <p className="line-clamp-1 text-caption leading-snug text-text-muted">
          {t('shell.game.recap.places')} {recap.places.join(', ')}
        </p>
      )}
      <button
        type="button"
        onClick={() => onAsk(t('shell.game.recap.askPrompt'))}
        aria-label={t('shell.game.recap.askAria')}
        data-testid="game-recap-ask"
        className="mt-auto flex items-center justify-center gap-1 whitespace-nowrap rounded-full border border-accent-rim/50 bg-accent-soft px-2.5 py-1 text-caption font-semibold text-accent transition-colors hover:border-accent-rim hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MessageCircle aria-hidden="true" className="size-3 shrink-0" />
        {t('shell.game.recap.ask')}
      </button>
    </section>
  )
})

/** Subscribes to `GameChanged`/`GameStopped` and paints the recap only when a game has a previous session. */
export const GameResumeRecapOverlay = memo(function GameResumeRecapOverlay({
  anchor,
  onAsk,
}: {
  anchor: HudRect
  onAsk: (question: string) => void
}) {
  const { recap, dismiss } = useGameResumeRecap()
  if (!recap) return null
  return <GameResumeRecapCard recap={recap} anchor={anchor} onAsk={onAsk} onDismiss={dismiss} />
})
