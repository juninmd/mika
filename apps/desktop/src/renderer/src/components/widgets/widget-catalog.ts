import { Catalog, createFunctionImplementation } from '@a2ui/web_core/catalog'
import { basicCatalog, createBasicCatalogFunctions, OpenUrlApi } from '@a2ui/web_core/catalogs/basic/v1'
import { ActionStep } from './ActionStep'
import { AnswerOption } from './AnswerOption'
import { CONTROL_COMPONENTS } from './basic-controls'
import { LAYOUT_COMPONENTS } from './basic-layout'
import { createCallMcpTool, type ToolCall } from './call-mcp-tool'
import { Chart } from './desktop-chart'
import { CONTENT_COMPONENTS } from './desktop-content'
import { DATA_COMPONENTS } from './desktop-data'
import { FACT_COMPONENTS } from './desktop-facts'
import { FIGURE_COMPONENTS } from './desktop-figures'
import { GAME_COMPONENTS } from './desktop-game'
import { LIST_COMPONENTS } from './desktop-lists'
import { PLAY_COMPONENTS } from './desktop-play'

/** Mirrored by `CATALOG` in `modules/widgets/protocol.rs`. */
const CATALOG_ID = 'https://github.com/juninmd/mika/a2ui/catalogs/desktop/v1'

const COMPONENTS = [
  ...LAYOUT_COMPONENTS,
  ...CONTROL_COMPONENTS,
  ...CONTENT_COMPONENTS,
  ...DATA_COMPONENTS,
  ...LIST_COMPONENTS,
  ...FIGURE_COMPONENTS,
  ...FACT_COMPONENTS,
  ...PLAY_COMPONENTS,
  ...GAME_COMPONENTS,
  Chart,
  ActionStep,
  AnswerOption,
]

/**
 * The basic catalog of A2UI 1.0 drawn with Mika's own components, plus the ones a small card on the
 * desktop asks for. `openUrl` leaves through the backend, which checks the scheme and offline mode: the
 * webview itself never opens a link.
 */
export function createWidgetCatalog(locale: string, openUrl: (url: string) => void) {
  const open = createFunctionImplementation(OpenUrlApi, (args) => openUrl(String(args.url)))
  const functions = createBasicCatalogFunctions({ locale }).map((fn) => (fn.name === open.name ? open : fn))
  return new Catalog(CATALOG_ID, '1.0', COMPONENTS, functions)
}

type WidgetCatalog = ReturnType<typeof createWidgetCatalog>

/** Functions a card of an MCP server names by catalog. Of the MCP catalog only `callMcpTool` is here. */
const MCP_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/mcp/catalog.json'

/**
 * What a card of an MCP server may name besides our own catalog: the basic one, with the same drawings,
 * and the call back to its server.
 */
export function createServerCatalogs(desktop: WidgetCatalog, callTool: (call: ToolCall) => void): WidgetCatalog[] {
  const functions = [...desktop.functions.values()]
  return [
    new Catalog(basicCatalog.id, '1.0', [...LAYOUT_COMPONENTS, ...CONTROL_COMPONENTS], functions),
    new Catalog(MCP_CATALOG_ID, '1.0', [] as typeof COMPONENTS, [createCallMcpTool(callTool)]),
  ]
}
