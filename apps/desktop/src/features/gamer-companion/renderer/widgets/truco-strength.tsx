import { useMemo } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import {
  type Rank,
  type StrengthStep,
  SUIT_COLORS,
  SUIT_SYMBOLS,
  strengthSteps,
  type TrucoCard,
  type TrucoVariant,
} from './truco-deck'

function Step({ step, inHand }: { step: StrengthStep; inHand: boolean }) {
  const tone = inHand
    ? 'border-info-rim bg-info-soft text-info'
    : step.suit
      ? 'border-warn/50 bg-surface-raise text-warn'
      : 'border-border-subtle bg-surface-raise text-text-main'
  return (
    <li
      aria-current={inHand || undefined}
      className={`flex h-6 min-w-8 items-center justify-center rounded-md border px-1 text-caption font-bold leading-none tabular-nums ${tone}`}
    >
      {step.rank}
      {step.suit && <span style={{ color: SUIT_COLORS[step.suit] }}>{SUIT_SYMBOLS[step.suit]}</span>}
    </li>
  )
}

/** Card strength, strongest first, in the corner of the table; the cards in the user's hand light up. */
export function TrucoStrength({
  variant,
  manilhaRank,
  hand,
}: {
  variant: TrucoVariant
  manilhaRank: Rank | undefined
  hand: TrucoCard[]
}) {
  const { t } = useI18n()
  const steps = useMemo(
    () => strengthSteps(variant === 'mineiro' || !manilhaRank ? 'mineiro' : manilhaRank),
    [variant, manilhaRank],
  )
  const held = new Set(hand.map((card) => card.power))
  return (
    <aside className="z-10 self-center rounded-xl border border-border-subtle bg-bg-surface/80 p-2 backdrop-blur-md md:absolute md:bottom-4 md:left-4 md:w-28">
      <h3 className="mb-1.5 text-center text-micro font-bold leading-tight text-text-muted">
        {t('settings.gamerCompanion.truco.strengthTitle')}
      </h3>
      <ol className="flex flex-wrap justify-center gap-1">
        {steps.map((step) => (
          <Step key={step.power} step={step} inHand={held.has(step.power)} />
        ))}
      </ol>
    </aside>
  )
}
