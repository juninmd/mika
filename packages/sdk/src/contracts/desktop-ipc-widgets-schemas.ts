import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

/** An A2UI 1.0 message. Its shape belongs to the specification: `@a2ui/web_core` validates it in the window. */
const a2uiMessageSchema = z.record(z.string(), z.unknown())

/** A numbered batch: after a snapshot the window drops the ones it already contains. */
export const widgetsBatchSchema = z.object({ seq: z.number(), messages: z.array(a2uiMessageSchema) })

/** Mirrored by `Op` in `modules/widgets/channel.rs`; answers only the widgets window. */
export const widgetsRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('snapshot') }),
  z.object({ op: z.literal('resize'), height: z.number().min(0).max(20_000) }),
  z.object({ op: z.literal('dismiss'), surfaceId: z.string() }),
  z.object({ op: z.literal('send'), message: a2uiMessageSchema }),
  z.object({ op: z.literal('open-url'), url: z.string().max(4096) }),
])

export const widgetsResponseSchema = z.union([widgetsBatchSchema, z.object({ ok: z.literal(true) })])

export type WidgetsBatch = z.infer<typeof widgetsBatchSchema>
export type WidgetsRequest = z.infer<typeof widgetsRequestSchema>

export const DESKTOP_WIDGETS_ROUTES = {
  widgets: {
    channel: DESKTOP_INVOKE_CHANNELS.Widgets,
    namespace: 'runtime',
    requestSchema: widgetsRequestSchema,
    responseSchema: widgetsResponseSchema,
  },
} as const
