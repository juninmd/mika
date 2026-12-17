import { motion } from 'framer-motion'
import { Spade, Sparkles } from 'lucide-react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { type BazaRecord, SUIT_COLORS, SUIT_SYMBOLS, type TrucoCard } from './truco-engine'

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
  const isButtonDisabled = disabled || !isUser
  const hover = isUser && !disabled ? { y: -8, scale: 1.05 } : {}
  const tap = isUser && !disabled ? { scale: 0.95 } : {}
  return (
    <motion.button
      type="button"
      disabled={isButtonDisabled}
      onClick={onClick}
      whileHover={hover}
      whileTap={tap}
      aria-label={label}
      className={`relative flex h-28 w-20 flex-col items-center justify-center rounded-xl border-2 border-border-subtle bg-surface-raise-strong p-2 shadow-xl backdrop-blur-md transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
      }`}
    >
      <div className="flex h-full w-full flex-col items-center justify-center rounded-lg border border-border-subtle bg-bg-surface/70">
        <Spade size={24} className="text-accent" aria-hidden="true" />
      </div>
    </motion.button>
  )
}

export function CardView({
  card,
  isUser,
  onClick,
  disabled,
  hidden = false,
}: {
  card: TrucoCard
  isUser: boolean
  onClick?: () => void
  disabled?: boolean
  hidden?: boolean
}) {
  const { t } = useI18n()
  const suitColor = SUIT_COLORS[card.suit]
  const symbol = SUIT_SYMBOLS[card.suit]
  const isButtonDisabled = disabled || !isUser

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
      disabled={isButtonDisabled}
      onClick={onClick}
      whileHover={isUser && !disabled ? { y: -8, scale: 1.05 } : {}}
      whileTap={isUser && !disabled ? { scale: 0.95 } : {}}
      aria-label={card.name}
      className={`relative flex h-28 w-20 flex-col justify-between rounded-xl border-2 p-2 shadow-xl backdrop-blur-md transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        card.isManilha
          ? 'border-warn bg-surface-raise'
          : 'border-border-subtle bg-surface-raise hover:border-info-rim hover:bg-surface-raise-strong'
      } ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
    >
      {card.isManilha && (
        <div className="absolute -top-2.5 -right-2.5 rounded-full bg-warn p-1 text-caption font-semibold text-bg-surface shadow-md">
          <Sparkles size={10} aria-hidden="true" />
        </div>
      )}

      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: suitColor }}>
        <span>{card.rank}</span>
        <span className="text-sm">{symbol}</span>
      </div>

      <div className="flex flex-col items-center justify-center">
        <span className="text-2xl" style={{ color: suitColor }}>
          {symbol}
        </span>
        <span className="mt-0.5 text-micro font-bold text-text-muted">{card.name}</span>
      </div>

      <div className="flex rotate-180 items-center justify-between text-xs font-semibold" style={{ color: suitColor }}>
        <span>{card.rank}</span>
        <span className="text-sm">{symbol}</span>
      </div>
    </motion.button>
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
            const index = group * 3 + slot
            const filled = index < score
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
      ? 'bg-info text-bg-surface scale-110'
      : winner === 'mika'
        ? 'bg-accent text-bg-surface scale-110'
        : winner === 'draw'
          ? 'bg-warn text-bg-surface'
          : 'bg-surface-raise-strong text-text-muted border border-border-subtle'

  return (
    <div className="flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-surface/80 px-3 py-1 text-caption font-bold text-text-muted">
      <span>{t('settings.gamerCompanion.truco.tricksLabel')}</span>
      <div className="flex gap-1.5">
        {[0, 1, 2].map((idx) => {
          const b = bazas[idx]
          const winner = b?.winner
          return (
            <div
              key={idx}
              className={`flex h-4 w-4 items-center justify-center rounded-full text-micro font-semibold transition ${winnerClass(winner)}`}
            >
              {winner === 'user' ? 'V' : winner === 'mika' ? 'M' : winner === 'draw' ? '=' : idx + 1}
            </div>
          )
        })}
      </div>
    </div>
  )
}
