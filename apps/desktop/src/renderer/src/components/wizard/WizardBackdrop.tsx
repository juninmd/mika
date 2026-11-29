import { memo } from 'react'

// One flat field with a single soft pool of light: the onboarding is a form, so nothing drifts or twinkles behind it.
export const WizardBackdrop = memo(function WizardBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{ background: 'var(--bg)' }}
    >
      <div
        className="absolute left-1/2 top-0 h-[60vh] w-[80vw] -translate-x-1/2"
        style={{ background: 'radial-gradient(ellipse at top, var(--accent-soft), transparent 70%)' }}
      />
    </div>
  )
})
