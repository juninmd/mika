import { Catalog, createFunctionImplementation } from '@a2ui/web_core/catalog'
import { createBasicCatalogFunctions, OpenUrlApi } from '@a2ui/web_core/catalogs/basic/v1'
import { ActionStep } from './ActionStep'
import { AnswerOption } from './AnswerOption'
import { CONTROL_COMPONENTS } from './basic-controls'
import { LAYOUT_COMPONENTS } from './basic-layout'
import { Chart } from './desktop-chart'
import { CONTENT_COMPONENTS } from './desktop-content'
import { DATA_COMPONENTS } from './desktop-data'
import { FACT_COMPONENTS } from './desktop-facts'
import { FIGURE_COMPONENTS } from './desktop-figures'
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
