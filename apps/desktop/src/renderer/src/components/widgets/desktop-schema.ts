import type * as A2ui from '@a2ui/web_core'
import { ActionSchema, DynamicNumberSchema, DynamicStringSchema, DynamicValueSchema } from '@a2ui/web_core/v1_0'
import { z } from 'zod/v3'

// The `zod/v3` of the app and the zod 3 of web_core are one library in two copies; comparing their types
// member by member is what the compiler gives up on.
const ours = (schema: unknown) => schema as z.ZodTypeAny

/** The kinds of property a component of Mika's own catalog can have. All but `action` take data bindings. */
export const PROP = {
  text: ours(DynamicStringSchema),
  number: ours(DynamicNumberSchema),
  /** Lists of records; `compose.rs` checks what is in each. */
  list: ours(DynamicValueSchema),
  action: ours(ActionSchema),
}

/** A component outside the basic catalog. `required` has to match its line in `compose.rs`. */
export function desktopApi(
  name: string,
  required: z.ZodRawShape,
  optional: Record<string, z.ZodTypeAny> = {},
): A2ui.ComponentApi {
  const loose = Object.fromEntries(Object.entries(optional).map(([key, schema]) => [key, schema.optional()]))
  const schema = z.object({ ...required, ...loose, weight: z.number().optional() })
  return { name, schema: schema as unknown as A2ui.ComponentApi['schema'] }
}
