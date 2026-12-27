import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { describe, expect, it } from 'vitest'
import { createWidgetCatalogs } from '../widget-catalogs'

const rust = (file: string) =>
  readFileSync(join(__dirname, '../../../../../../src-tauri/src/modules/widgets', file), 'utf8')

const [basic, desktop] = createWidgetCatalogs('pt-BR', () => {})

describe('widget catalogs', () => {
  // The backend refuses what is not on its list and the renderer drops what it cannot draw: a name on
  // one side only is a card that silently never appears.
  it('draws every component of the basic catalog, the same ones the backend accepts', () => {
    const accepted = [...rust('compose.rs').matchAll(/^ {4}\("(\w+)", &\[/gm)].map((match) => match[1])
    const drawn = [...basic.components.keys()].sort()
    expect(drawn).toEqual([...basicCatalog.components.keys()].sort())
    expect(accepted.sort()).toEqual(drawn)
  })

  it('answers to the catalog ids the backend writes', () => {
    const protocol = rust('protocol.rs')
    for (const { id } of [basic, desktop]) expect(protocol).toContain(`"${id}"`)
  })
})
