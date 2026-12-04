import { describe, expect, it } from 'vitest'
import { getTheme, THEMES } from '../themes'

/** WCAG 2.x relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

describe('contraste dos temas', () => {
  // Floors are WCAG AA (text 4.5:1, control boundary 3:1). The ceiling is the product ask:
  // the old themes hit 17:1 and read as harsh, so body text stays near 10-11:1.
  it.each(THEMES.map((t) => [t.id, t] as const))('%s fica em AA sem ofuscar', (_id, theme) => {
    const c = theme.colors
    const pairs: Array<[name: string, fg: string, bg: string, min: number]> = [
      ['texto / fundo', c.text, c.background, 4.5],
      ['texto / realce', c.text, c.raise, 4.5],
      ['secundário / cartão', c.textMuted, c.surface, 4.5],
      ['terciário / realce', c.textSubtle, c.raise, 4.5],
      ['acento em texto / cartão', c.accentText, c.surface, 4.5],
      ['rótulo / botão de acento', c.onAccent, c.accent, 4.5],
      ['borda de controle / cartão', c.borderStrong, c.surface, 3],
      ['acento / cartão', c.accent, c.surface, 3],
      ['sucesso / realce', c.neuralMint, c.raise, 4.5],
      ['erro / realce', c.neuralCoral, c.raise, 4.5],
    ]
    for (const [name, fg, bg, min] of pairs) {
      expect(contrast(fg, bg), `${theme.id}: ${name}`).toBeGreaterThanOrEqual(min)
    }
    expect(contrast(c.text, c.background), `${theme.id}: texto principal ofusca`).toBeLessThanOrEqual(12)
  })

  it('ids removidos caem no tema mais próximo, não no padrão', () => {
    expect(getTheme('cyberpunk').id).toBe('midnight-galaxy')
    expect(getTheme('synthwave').id).toBe('lilac')
    expect(getTheme('neon-mint').id).toBe('graphite')
    expect(getTheme('dark').id).toBe('graphite')
    expect(getTheme('nao-existe').id).toBe(THEMES[0]?.id)
  })
})
