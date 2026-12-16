import { describe, expect, it } from 'vitest'
import { withGameTheme } from '../mini-game-theme'

const GAME = '<html><head><style>:root { --accent: teal; }</style></head><body></body></html>'

describe('withGameTheme', () => {
  it('paints the game with the active app theme, after the game defaults so it wins', () => {
    const theme: Record<string, string> = { '--accent': ' hsl(330 60% 70%)', '--info': '#8ab4d8' }
    const html = withGameTheme(GAME, (name) => theme[name] ?? '')

    expect(html).toContain('<style>:root{--accent:hsl(330 60% 70%);--info:#8ab4d8}</style></head>')
    expect(html.indexOf('--accent: teal')).toBeLessThan(html.indexOf('--accent:hsl'))
  })

  // A theme value is user data: it must never close the <style> and inject markup into the game.
  it('drops a value that could break out of the style element', () => {
    const theme: Record<string, string> = { '--accent': 'red}</style><script>alert(1)</script>', '--info': '#fff' }
    const html = withGameTheme(GAME, (name) => theme[name] ?? '')

    expect(html).not.toContain('<script>')
    expect(html).toContain('<style>:root{--info:#fff}</style>')
  })

  it('leaves the game untouched when no theme variable is readable', () => {
    expect(withGameTheme(GAME, () => '')).toBe(GAME)
  })
})
