import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

/** An A2UI 1.0 message. Its shape belongs to the specification: `@a2ui/web_core` validates it in the window. */
const a2uiMessageSchema = z.record(z.string(), z.unknown())

/** Milliseconds of a card that leaves by itself; `held` while the owner reads it, when time does not run. */
const widgetLeavingSchema = z.object({ left: z.number(), total: z.number(), held: z.boolean() })

/** The MCP server that sent a card, and how the last thing asked of it there went. */
const widgetOriginSchema = z.object({
  server: z.string(),
  state: z.enum(['idle', 'busy', 'done', 'failed']),
  text: z.string().optional(),
})

/**
 * A numbered batch: after a snapshot the window drops the ones it already contains. `leaving` has every
 * card about to leave and `origins` every card of a server, by surface: A2UI has no message for either,
 * and a server must not be able to say whose card it is.
 */
export const widgetsBatchSchema = z.object({
  seq: z.number(),
  messages: z.array(a2uiMessageSchema),
  leaving: z.record(z.string(), widgetLeavingSchema),
  origins: z.record(z.string(), widgetOriginSchema),
  pinned: z.array(z.string()),
})

/** What is filled in on a card of an MCP server. */
const filledSchema = z.record(z.string(), z.unknown()).optional()

/** Mirrored by `Op` in `modules/widgets/channel.rs`; answers only the widgets window. */
export const widgetsRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('snapshot') }),
  z.object({ op: z.literal('resize'), height: z.number().min(0).max(20_000) }),
  z.object({ op: z.literal('dismiss'), surfaceId: z.string() }),
  z.object({ op: z.literal('hold'), surfaceId: z.string(), held: z.boolean() }),
  z.object({ op: z.literal('pin'), surfaceId: z.string(), pinned: z.boolean() }),
  z.object({ op: z.literal('send'), message: a2uiMessageSchema, data: filledSchema }),
  z.object({ op: z.literal('filled'), surfaceId: z.string(), data: z.record(z.string(), z.unknown()) }),
  z.object({
    op: z.literal('call-tool'),
    surfaceId: z.string(),
    name: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    target: z.string().optional(),
    data: filledSchema,
  }),
  z.object({ op: z.literal('open-url'), url: z.string().max(4096) }),
  z.object({ op: z.literal('picture'), address: z.string().max(64) }),
])

/** Pixels of a picture the backend fetched; `null` when it is no longer kept. */
const widgetPictureSchema = z.object({ picture: z.string().startsWith('data:image/').nullable() })

export const widgetsResponseSchema = z.union([
  widgetsBatchSchema,
  widgetPictureSchema,
  z.object({ ok: z.literal(true) }),
])

export type WidgetLeaving = z.infer<typeof widgetLeavingSchema>
export type WidgetOrigin = z.infer<typeof widgetOriginSchema>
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
