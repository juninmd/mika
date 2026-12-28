import { createFunctionImplementation } from '@a2ui/web_core/catalog'
import { DynamicStringSchema, DynamicValueSchema } from '@a2ui/web_core/v1_0'
import { z } from 'zod/v3'

export type ToolCall = { surfaceId: string; name: string; arguments: Record<string, unknown>; target?: string }

type Api = Parameters<typeof createFunctionImplementation>[0]

const ours = (schema: unknown) => schema as z.ZodTypeAny

/**
 * `callMcpTool` of the A2UI MCP catalog. It asks for a click: a server that puts the call in a property,
 * where it would run as soon as the card is drawn, is refused.
 */
export function createCallMcpTool(callTool: (call: ToolCall) => void) {
  const api = {
    name: 'callMcpTool',
    returnType: 'void',
    requiresUserActivation: true,
    schema: z.object({
      name: ours(DynamicStringSchema),
      arguments: z.record(ours(DynamicValueSchema)).optional(),
      targetDataPath: ours(DynamicStringSchema).optional(),
    }),
  }
  return createFunctionImplementation(api as unknown as Api, (args, context) => {
    const { name, targetDataPath } = args as { name: unknown; targetDataPath?: unknown }
    const target = targetDataPath ? String(targetDataPath) : undefined
    callTool({
      surfaceId: context.surface?.id ?? '',
      name: String(name),
      arguments: (args as { arguments?: Record<string, unknown> }).arguments ?? {},
      target: target && !target.startsWith('/') ? `${context.path.replace(/\/$/, '')}/${target}` : target,
    })
  })
}
