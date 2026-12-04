import { getTheme, type Theme } from '../themes'

function hexToRgb(hex: string): [number, number, number] | null {
  const normalized = hex.trim().replace('#', '')
  const value =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => char + char)
          .join('')
      : normalized
  if (value.length !== 6 || !/^[0-9a-f]{6}$/i.test(value)) return null
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ]
}

export function toAccentTriple(color: string): { h: number; s: number; l: number } | null {
  const rgb = hexToRgb(color)
  if (!rgb) return null
  const [r, g, b] = rgb.map((c) => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { h: 0, s: 0, l: Math.round(l * 100) }
  const s = delta / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r) h = ((g - b) / delta) % 6
  else if (max === g) h = (b - r) / delta + 2
  else h = (r - g) / delta + 4
  h = Math.round(h * 60)
  if (h < 0) h += 360
  return { h, s: Math.round(s * 100), l: Math.round(l * 100) }
}

/** Sonido só conhece claro/escuro: a polaridade do tema decide, a cor vem dos tokens abaixo. */
const TOKENS: Array<[cssVar: string, key: keyof Theme['colors']]> = [
  ['--bg', 'background'],
  ['--surface', 'surface'],
  ['--glass-layer', 'glassLayer'],
  ['--surface-raise', 'raise'],
  ['--surface-sunken', 'sunken'],
  ['--border', 'border'],
  ['--border-subtle', 'border'],
  ['--border-strong', 'borderStrong'],
  ['--text', 'text'],
  ['--text-muted', 'textMuted'],
  ['--text-subtle', 'textSubtle'],
  ['--accent-text', 'accentText'],
  ['--accent-contrast', 'onAccent'],
  ['--primary', 'primary'],
  ['--neon-primary', 'neonAccent'],
  ['--neural-purple', 'neuralPurple'],
  ['--neural-cyan', 'neuralCyan'],
  ['--neural-mint', 'neuralMint'],
  ['--neural-coral', 'neuralCoral'],
]

export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.dataset.mikaTheme = theme.id
  root.dataset.theme = theme.scheme
  root.dataset.scheme = theme.scheme
  root.style.colorScheme = theme.scheme
  for (const [cssVar, key] of TOKENS) root.style.setProperty(cssVar, theme.colors[key])

  const accent = toAccentTriple(theme.colors.accent)
  if (accent) {
    root.style.setProperty('--accent-h', String(accent.h))
    root.style.setProperty('--accent-s', `${accent.s}%`)
    root.style.setProperty('--accent-l', `${accent.l}%`)
  }
}

export function applyThemeById(id: string): void {
  applyTheme(getTheme(id))
}
