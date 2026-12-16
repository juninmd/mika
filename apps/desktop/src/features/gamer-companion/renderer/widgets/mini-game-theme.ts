// Theme tokens the iframe games read (`modules/gamer/minigame_shell.rs`). The sandboxed iframe does
// not inherit the app CSS, so the active theme is copied into its document.
const GAME_THEME_VARS = [
  '--bg',
  '--surface',
  '--surface-raise',
  '--surface-sunken',
  '--border-subtle',
  '--border-strong',
  '--text',
  '--text-muted',
  '--accent',
  '--info',
  '--warn',
  '--ok',
  '--danger',
] as const

// Colors only: no `<`, `;`, `{` or `}`, so a value cannot leave the declaration or the <style>.
const SAFE_CSS_VALUE = /^[#\w\s%(),./-]+$/

export function withGameTheme(html: string, readVar: (name: string) => string): string {
  const declarations = GAME_THEME_VARS.map((name) => [name, readVar(name).trim()] as const)
    .filter(([, value]) => SAFE_CSS_VALUE.test(value))
    .map(([name, value]) => `${name}:${value}`)
  if (declarations.length === 0) return html
  return html.replace('</head>', () => `<style>:root{${declarations.join(';')}}</style></head>`)
}

export function readRootThemeVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name)
}
