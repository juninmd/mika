import type * as A2ui from '@a2ui/web_core'
import { MessageProcessor } from '@a2ui/web_core/processing'
import { describe, expect, it, vi } from 'vitest'
import { createServerCatalogs, createWidgetCatalog } from '../widget-catalog'

const BASIC = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json'
const MCP = 'https://a2ui.org/specification/v1_0/catalogs/mcp/catalog.json'

const next = {
  '@call': 'callMcpTool',
  catalogId: MCP,
  args: { name: 'next_day', arguments: { after: { '@path': '/day' } }, targetDataPath: '/day' },
}

/** The card a server would send, drawn far enough to run what is on it. */
function draw(components: Record<string, unknown>[]) {
  const callTool = vi.fn()
  const desktop = createWidgetCatalog('pt-BR', () => {})
  const processor = new MessageProcessor([desktop, ...createServerCatalogs(desktop, callTool)], undefined, {
    version: '1.0',
  })
  const createSurface = { surfaceId: 'mcp:cinema:a', catalogId: desktop.id, components, dataModel: { day: 'Hoje' } }
  const errors = processor.processMessagesWithErrors([{ version: '1.0', createSurface }])
  const surface = processor.getSurface('mcp:cinema:a') as A2ui.SurfaceModel<A2ui.ComponentApi>
  return { callTool, errors, surface }
}

describe('the card of an MCP server', () => {
  it('may name the basic catalog on each component', () => {
    const { surface } = draw([{ id: 'root', component: 'Text', catalogId: BASIC, text: 'oi' }])
    expect(surface.componentsModel.get('root')).toBeTruthy()
  })

  it('calls its server back on a click, with its bindings resolved', async () => {
    const { callTool, surface } = draw([{ id: 'root', component: 'Text', text: 'oi' }])
    const { DataContext } = await import('@a2ui/web_core/resolution')
    new DataContext(surface, '/').resolveAction({ functionCall: next } as never)
    expect(callTool).toHaveBeenCalledWith({
      surfaceId: 'mcp:cinema:a',
      name: 'next_day',
      arguments: { after: 'Hoje' },
      target: '/day',
    })
  })

  // A call in a property would run as soon as the card is drawn, with nobody asking for it.
  it('cannot call a tool without a click', async () => {
    const { callTool, surface } = draw([{ id: 'root', component: 'Text', text: 'oi' }])
    const { DataContext } = await import('@a2ui/web_core/resolution')
    surface.onError.subscribe(() => {})
    new DataContext(surface, '/').subscribeDynamicValue(next as never, () => {})
    expect(callTool).not.toHaveBeenCalled()
  })
})
