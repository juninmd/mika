import { createComponentImplementation, type ReactA2uiComponentProps, type ReactCatalogComponent } from '@a2ui/react'
import type * as A2ui from '@a2ui/web_core'
import type { InferredComponentApiSchemaType } from '@a2ui/web_core/catalog'
import type { FC } from 'react'

/**
 * `@a2ui/react` types its schemas with the zod of the app (4, a peer) and `@a2ui/web_core` with its own
 * (3), so the two do not fit on paper. At run time the renderer never touches the schema: it only passes
 * on the object web_core made.
 */
export type WidgetComponent = A2ui.ComponentApi & Pick<Extract<ReactCatalogComponent, { render: unknown }>, 'render'>

export function widgetComponent<Api extends A2ui.ComponentApi>(
  api: Api,
  Component: FC<ReactA2uiComponentProps<A2ui.ResolveA2uiProps<InferredComponentApiSchemaType<Api>>>>,
): WidgetComponent {
  return createComponentImplementation(api, Component) as unknown as WidgetComponent
}
