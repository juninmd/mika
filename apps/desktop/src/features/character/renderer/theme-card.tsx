import { GlassCard } from '@mika/sdk-ui/settings'
import type { Theme } from '../../../renderer/src/themes'

type ThemeCardProps = {
  theme: Theme
  active: boolean
  saving: boolean
  disabled: boolean
  onPick: () => void
}

/** Um tema da grade: três amostras de cor e o nome; marcado quando é o tema pintado. */
export function ThemeCard({ theme, active, saving, disabled, onPick }: ThemeCardProps) {
  const base =
    'w-full text-center transition duration-200 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none rounded-lg p-1'
  return (
    <GlassCard accent={active} accentHue={theme.id === 'light' ? 45 : 270}>
      <button
        type="button"
        aria-pressed={active}
        disabled={disabled}
        onClick={onPick}
        className={saving ? `${base} animate-pulse` : base}
      >
        <div className="flex gap-1 justify-center mb-2">
          {(
            [
              ['background', theme.colors.background],
              ['surface', theme.colors.surface],
              ['accent', theme.colors.accent],
            ] as const
          ).map(([role, color]) => (
            <div key={role} className="h-8 w-6 rounded-md" style={{ backgroundColor: color }} />
          ))}
        </div>
        <div className={`text-caption font-bold ${active ? 'text-accent' : 'text-text-muted'}`}>{theme.name}</div>
        {active && <div aria-hidden="true" className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-accent" />}
      </button>
    </GlassCard>
  )
}
