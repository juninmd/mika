import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AuroraField } from '../AuroraField'
import { GlassSlider } from '../GlassSlider'

// A `description` renderizada pelo próprio primitivo tem de ser anunciada como descrição do
// controle (mesmo contrato que GlassToggle já cumpre via descId + aria-describedby): quem foca
// o campo ouve rótulo + descrição, não só o rótulo.
function describedByIds(html: string): string[] {
  const match = html.match(/aria-describedby="([^"]*)"/)
  return match ? match[1].split(/\s+/).filter(Boolean) : []
}

function expectDescriptionLinked(html: string, description: string, externalId?: string) {
  const ids = describedByIds(html)
  if (externalId) expect(ids).toContain(externalId)
  const linked = ids.filter((id) => id !== externalId && html.includes(`id="${id}"`) && html.includes(description))
  expect(linked.length).toBeGreaterThan(0)
}

describe('description ligada ao controle via aria-describedby', () => {
  it('GlassSlider referencia a própria description (e preserva id externo)', () => {
    const html = renderToStaticMarkup(
      createElement(GlassSlider, {
        label: 'Volume',
        description: 'Ajuda do volume',
        describedBy: 'external-help',
        value: 5,
        min: 0,
        max: 10,
      }),
    )
    expectDescriptionLinked(html, 'Ajuda do volume', 'external-help')
  })

  it('AuroraField referencia a própria description (e preserva id externo)', () => {
    const html = renderToStaticMarkup(
      createElement(AuroraField, {
        label: 'Nome',
        description: 'Ajuda do nome',
        describedBy: 'external-help',
        value: 'Ada',
        onChange: () => {},
      }),
    )
    expectDescriptionLinked(html, 'Ajuda do nome', 'external-help')
  })
})
