import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { describe, expect, it } from 'vitest'
import { createWidgetCatalog } from '../widget-catalog'
import { SKY, widgetIcon } from '../widget-icons'

const rust = (file: string) =>
  readFileSync(join(__dirname, '../../../../../../src-tauri/src/modules/widgets', file), 'utf8')

const catalog = createWidgetCatalog('pt-BR', () => {})
const drawn = [...catalog.components.keys()]
/** Name of each component the backend takes from the model, and the properties it asks for. */
const accepted = new Map(
  [...rust('compose.rs').matchAll(/^ {4}\("(\w+)", &\[(.*)\]\),$/gm)].map(([, name, props]) => [
    name,
    [...props.matchAll(/"(\w+)"/g)].map((match) => match[1]),
  ]),
)

/** Drawn for the backend alone (`activity.rs`, `ask.rs`). */
const BACKEND_ONLY = ['ActionStep', 'AnswerOption']

describe('widget catalog', () => {
  it('draws every component of the basic catalog', () => {
    expect(drawn).toEqual(expect.arrayContaining([...basicCatalog.components.keys()]))
  })

  // The backend refuses what is not on its list and the renderer drops what it cannot draw: a name on
  // one side only is a card that silently never appears.
  it('takes from the model everything it draws, but not what only the backend may claim', () => {
    expect([...accepted.keys(), ...BACKEND_ONLY].sort()).toEqual([...drawn].sort())
  })

  it('refuses in the backend what the component would refuse to draw', () => {
    const own = [...catalog.components].filter(
      ([name]) => !basicCatalog.components.has(name) && !BACKEND_ONLY.includes(name),
    )
    for (const [name, { schema }] of own) {
      const { shape } = schema as unknown as { shape: Record<string, { isOptional(): boolean }> }
      const required = Object.keys(shape).filter((key) => !shape[key].isOptional())
      expect(accepted.get(name)?.sort(), name).toEqual(required.sort())
    }
  })

  // One the backend takes and the window does not know would be drawn as a cloud: a wrong forecast.
  it('has a drawing for every kind of weather', () => {
    const list = /CONDITIONS: &\[&str\] = &\[(.*)\]/.exec(rust('records.rs'))?.[1] ?? ''
    expect([...list.matchAll(/"(\w+)"/g)].map((match) => match[1])).toEqual(Object.keys(SKY))
  })

  it('answers to the catalog id the backend writes', () => {
    expect(rust('protocol.rs')).toContain(`"${catalog.id}"`)
  })
})

// The Rust side names the icon of each step; one the window does not know becomes the "i" of information.
it('knows every icon the steps of the backend name', () => {
  const named = [...rust('activity.rs').matchAll(/label\("\w+", "(\w+)"/g)].map((match) => match[1])
  expect(named.length).toBeGreaterThan(10)
  expect(named.filter((name) => widgetIcon(name) === widgetIcon('?'))).toEqual([])
})
