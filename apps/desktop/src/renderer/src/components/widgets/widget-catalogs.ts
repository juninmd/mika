import { Catalog, createFunctionImplementation } from '@a2ui/web_core/catalog'
import { basicCatalog, createBasicCatalogFunctions, OpenUrlApi } from '@a2ui/web_core/catalogs/basic/v1'
import { ActionStep } from './ActionStep'
import { CONTROL_COMPONENTS } from './basic-controls'
import { LAYOUT_COMPONENTS } from './basic-layout'

/** Mirrored by `DESKTOP_CATALOG` in `modules/widgets/protocol.rs`. */
const DESKTOP_CATALOG_ID = 'https://github.com/juninmd/mika/a2ui/catalogs/desktop/v1'

/**
 * The basic catalog of A2UI 1.0 drawn with Mika's own components, and the same plus `ActionStep` for the
 * cards her backend builds. `openUrl` leaves through the backend, which checks the scheme and offline mode:
 * the webview itself never opens a link.
 */
export function createWidgetCatalogs(locale: string, openUrl: (url: string) => void) {
  const open = createFunctionImplementation(OpenUrlApi, (args) => openUrl(String(args.url)))
  const functions = createBasicCatalogFunctions({ locale }).map((fn) => (fn.name === open.name ? open : fn))
  const components = [...LAYOUT_COMPONENTS, ...CONTROL_COMPONENTS]
  return [
    new Catalog(basicCatalog.id, '1.0', components, functions),
    new Catalog(DESKTOP_CATALOG_ID, '1.0', [...components, ActionStep], functions),
  ]
}
