import { memo } from 'react'

type StageBackdropProps = {
  backgroundMode: 'transparent' | 'semi-transparent' | 'solid'
  backgroundSolidColor: string
}

export const StageBackdrop = memo(function StageBackdrop({ backgroundMode, backgroundSolidColor }: StageBackdropProps) {
  if (backgroundMode === 'transparent') return null

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ zIndex: 'var(--layer-ambient)' }}>
      <div
        data-testid="stage-backdrop-fill"
        data-stage-solid={backgroundMode === 'solid' ? '' : undefined}
        className={`absolute inset-0 transition-opacity duration-1000 ${backgroundMode === 'solid' ? '' : 'stage-haze'}`}
        style={{
          opacity: backgroundMode === 'solid' ? 1 : 0.35,
          background: `linear-gradient(180deg, ${backgroundMode === 'solid' ? backgroundSolidColor : 'transparent'}, var(--bg))`,
        }}
      />

      {/* One quiet pool of light behind the avatar; no drifting nebulae, particles or scan lines. */}
      <div
        className="absolute left-1/2 top-[44%] h-[60cqh] w-[50cqw] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: 'radial-gradient(closest-side, var(--accent-soft), transparent)', opacity: 0.6 }}
      />
    </div>
  )
})
