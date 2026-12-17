import { motion, useReducedMotion } from 'framer-motion'
import { Spade, Sparkles, Zap } from 'lucide-react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { type BazaRecord, SUIT_COLORS, SUIT_SYMBOLS, type TrucoCard } from './truco-engine'

const CARD_BASE =
  'relative flex h-28 w-20 shrink-0 flex-col justify-between overflow-hidden rounded-xl border-2 p-2 shadow-xl'

function Corner({ card, flipped }: { card: TrucoCard; flipped?: boolean }) {
  return (
    <div
      className={`flex flex-col items-center leading-none ${flipped ? 'rotate-180 self-end' : 'self-start'}`}
      style={{ color: SUIT_COLORS[card.suit] }}
    >
      <span className="text-sm font-bold">{card.rank}</span>
      <span className="text-xs">{SUIT_SYMBOLS[card.suit]}</span>
    </div>
  )
}

function CoveredCardButton({
  isUser,
  onClick,
  disabled,
  label,
}: {
  isUser: boolean
  onClick?: () => void
  disabled?: boolean
  label: string
}) {
  const reduce = useReducedMotion()
  const interactive = isUser && !disabled
  return (
    <motion.button
      type="button"
      disabled={!interactive}
      onClick={onClick}
      aria-label={label}
      whileHover={interactive && !reduce ? { y: -14, scale: 1.08, rotate: 0, zIndex: 20 } : undefined}
      whileTap={interactive && !reduce ? { scale: 0.94 } : undefined}
      className={`${CARD_BASE} items-center justify-center border-border-subtle bg-surface-raise-strong ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <span className="absolute inset-1.5 flex items-center justify-center rounded-lg border border-border-subtle bg-bg-surface/70">
        <Spade size={24} className="text-accent" aria-hidden="true" />
      </span>
    </motion.button>
  )
}

export function CardView({
  card,
  isUser,
  onClick,
  disabled,
  dimmed,
  highlight,
  hidden = false,
}: {
  card: TrucoCard
  isUser: boolean
  onClick?: () => void
  disabled?: boolean
  dimmed?: boolean
  highlight?: boolean
  hidden?: boolean
}) {
  const { t } = useI18n()
  const reduce = useReducedMotion()
  const interactive = isUser && !disabled
  const tone = card.isManilha
    ? 'border-warn bg-surface-raise'
    : 'border-border-subtle bg-surface-raise hover:border-info-rim'
  const ring = highlight ? 'ring-2 ring-accent shadow-2xl' : ''

  if (hidden) {
    return (
      <CoveredCardButton
        isUser={isUser}
        onClick={onClick}
        disabled={disabled}
        label={t('settings.gamerCompanion.truco.coveredCard')}
      />
    )
  }

  return (
    <motion.button
      type="button"
      disabled={!interactive}
      onClick={onClick}
      aria-label={card.name}
      title={card.name}
      whileHover={interactive && !reduce ? { y: -14, scale: 1.08, rotate: 0, zIndex: 20 } : undefined}
      whileTap={interactive && !reduce ? { scale: 0.94 } : undefined}
      className={`${CARD_BASE} ${tone} ${ring} transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        interactive ? 'cursor-pointer' : 'cursor-default'
      } ${dimmed ? 'opacity-50' : ''}`}
    >
      {card.isManilha && (
        <motion.span
          aria-hidden="true"
          className="absolute -right-1 -top-1 rounded-full bg-warn p-1 text-bg-surface shadow-md"
          animate={reduce ? undefined : { rotate: [0, 18, -18, 0], scale: [1, 1.15, 1] }}
          transition={{ duration: 2.4, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
        >
          <Sparkles size={10} />
        </motion.span>
      )}
      <Corner card={card} />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-4xl opacity-90">
        <span style={{ color: SUIT_COLORS[card.suit] }}>{SUIT_SYMBOLS[card.suit]}</span>
      </span>
      <Corner card={card} flipped />
    </motion.button>
  )
}

export function CardBack() {
  return (
    <div aria-hidden="true" className={`${CARD_BASE} items-center justify-center border-accent-rim/60 bg-accent-soft`}>
      <div className="absolute inset-1.5 rounded-lg border border-accent-rim/50" />
      <Zap size={22} className="text-accent" />
    </div>
  )
}

export function BeanScore({ score, tone }: { score: number; tone: 'user' | 'mika' }) {
  const { t } = useI18n()
  const filledClass = tone === 'user' ? 'bg-info' : 'bg-accent'
  return (
    <div role="img" aria-label={t('settings.gamerCompanion.truco.beansLabel')} className="flex items-center gap-1">
      {[0, 1, 2, 3].map((group) => (
        <div key={group} className="flex items-center gap-0.5">
          {[0, 1, 2].map((slot) => {
            const filled = group * 3 + slot < score
            return (
              <span
                key={slot}
                aria-hidden="true"
                className={`h-2.5 w-1.5 -rotate-12 rounded-[50%] transition ${filled ? filledClass : 'border border-border-subtle bg-surface-raise-strong/70'}`}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}

export function BazaDots({ bazas }: { bazas: BazaRecord[] }) {
  const { t } = useI18n()
  const winnerClass = (winner: BazaRecord['winner']) =>
    winner === 'user'
      ? 'bg-info text-bg-surface'
      : winner === 'mika'
        ? 'bg-accent text-bg-surface'
        : winner === 'draw'
          ? 'bg-warn text-bg-surface'
          : 'bg-surface-raise-strong text-text-muted border border-border-subtle'

  return (
    <div className="flex items-center gap-2 rounded-full border border-border-subtle bg-bg-surface/80 px-3 py-1 text-caption font-bold text-text-muted">
      <span>{t('settings.gamerCompanion.truco.tricksLabel')}</span>
      <div className="flex gap-1.5">
        {[0, 1, 2].map((idx) => {
          const winner = bazas[idx]?.winner
          return (
            <motion.div
              key={`${idx}-${winner ?? 'open'}`}
              initial={winner ? { scale: 0.4 } : false}
              animate={{ scale: winner ? 1.1 : 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 16 }}
              className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-semibold ${winnerClass(winner)}`}
            >
              {winner === 'user' ? 'V' : winner === 'mika' ? 'M' : winner === 'draw' ? '=' : idx + 1}
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
