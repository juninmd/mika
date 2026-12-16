import { defineTheme, type Theme } from './theme-palette'
import { EXTRA_THEMES } from './themes-extra'
import { userThemes } from './user-themes'

export type { Theme } from './theme-palette'

export const THEMES: Theme[] = [
  defineTheme('neural-glass', 'Ardósia', 'dark', {
    background: '#1a1f28',
    surface: '#222833',
    raise: '#2a313d',
    sunken: '#171b23',
    border: '#2f3643',
    borderStrong: '#68738a',
    text: '#c8cfda',
    textMuted: '#9aa4b4',
    textSubtle: '#909aab',
    accent: '#86c2b3',
    accentText: '#93ccbe',
    onAccent: '#12302a',
  }),
  ...EXTRA_THEMES,
]

/** Ids de temas removidos: quem tinha um salvo cai no mais próximo. */
export const LEGACY_THEME_IDS: Record<string, string> = {
  dark: 'graphite',
  'neon-mint': 'graphite',
  cyberpunk: 'midnight-galaxy',
  synthwave: 'lilac',
}

export const DEFAULT_THEME_ID = THEMES[0].id

export function getTheme(id: string): Theme {
  const resolved = LEGACY_THEME_IDS[id] ?? id
  return THEMES.find((t) => t.id === resolved) || userThemes().find((t) => t.id === resolved) || THEMES[0]
}
