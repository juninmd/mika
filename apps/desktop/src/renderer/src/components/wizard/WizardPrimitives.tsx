import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

export function StepHeader({ step, title, description }: { step: string; title: string; description: string }) {
  return (
    <header className="mb-4">
      <h2 className="font-display text-2xl font-semibold tracking-[-0.02em] text-text-main">{title}</h2>
      <p className="mt-1 max-w-[65ch] text-sm text-text-muted">
        <span className="tabular-nums text-text-subtle">{step}.</span> {description}
      </p>
    </header>
  )
}

/** Mesma linguagem visual de `GlassChoiceCards` (marca de seleção, filete superior, hover-lift sem motion reduzido). */
export function OptionCard({
  description,
  disabled,
  icon,
  onClick,
  selected,
  title,
}: {
  description: string
  disabled?: boolean
  /** Lucide glyph that says what the choice is (local, cloud, voice off…) before the text is read. */
  icon?: ReactNode
  onClick: () => void
  selected: boolean
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`group relative flex w-full items-start gap-3 overflow-hidden rounded-lg border p-3 text-left transition-[scale,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:p-3.5 ${
        selected
          ? 'border-accent-rim bg-accent-soft'
          : 'border-border-subtle bg-transparent enabled:hover:bg-surface-raise'
      }`}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={`flex size-8 shrink-0 items-center justify-center transition-colors duration-150 ${selected ? 'text-accent' : 'text-text-muted'}`}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-semibold ${selected ? 'text-accent-text' : 'text-text-main'}`}>
          {title}
        </span>
        <span className="mt-1 block text-caption leading-relaxed text-text-muted">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-[scale,background-color,border-color,color] duration-150 ${
          selected ? 'scale-100 border-accent bg-accent text-bg-deep' : 'scale-75 border-border-subtle text-transparent'
        }`}
      >
        {selected && <Check size={11} strokeWidth={3} />}
      </span>
    </button>
  )
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mm-shake mt-4 rounded-xl border border-danger-rim bg-danger-soft px-3 py-2 text-sm text-danger"
    >
      {message}
    </div>
  )
}

export function PrimaryButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center rounded-lg bg-[var(--action)] px-5 py-2.5 text-sm font-semibold text-[var(--action-contrast)] transition-[opacity,scale] duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  )
}

export function SecondaryButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center rounded-lg border border-border-subtle px-5 py-2.5 text-sm font-medium text-text-main transition-[background-color,border-color,scale] duration-150 hover:border-border-strong active:scale-[0.98] hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  )
}
