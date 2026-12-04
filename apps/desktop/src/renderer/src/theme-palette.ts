export type ThemeScheme = 'dark' | 'light'

/** Paleta base de um tema. Todo o resto (legado e derivados) sai daqui em `defineTheme`. */
export type ThemePalette = {
  background: string
  surface: string
  raise: string
  sunken: string
  border: string
  borderStrong: string
  text: string
  textMuted: string
  textSubtle: string
  accent: string
  accentText: string
  onAccent: string
}

export type Theme = {
  name: string
  id: string
  scheme: ThemeScheme
  colors: ThemePalette & {
    primary: string
    neonAccent: string
    neonSecondary: string
    neuralPurple: string
    neuralCyan: string
    neuralMint: string
    neuralCoral: string
    glassLayer: string
  }
}

const SEMANTIC = {
  dark: { ok: '#86bf9b', danger: '#df8f93' },
  light: { ok: '#286c45', danger: '#b23a43' },
} as const

/** Aliases legados apontam para a paleta nova: nenhum consumidor antigo volta a ver neon. */
export function defineTheme(id: string, name: string, scheme: ThemeScheme, p: ThemePalette): Theme {
  const sem = SEMANTIC[scheme]
  return {
    id,
    name,
    scheme,
    colors: {
      ...p,
      primary: p.accent,
      neonAccent: p.accent,
      neonSecondary: p.accentText,
      neuralPurple: p.accentText,
      neuralCyan: p.accent,
      neuralMint: sem.ok,
      neuralCoral: sem.danger,
      glassLayer: p.surface,
    },
  }
}
