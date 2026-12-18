import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

/** Tema lido de `<app_data>/themes/<id>.json`. Com `error`, `colors` vem vazio e o tema não é usado. */
export const userThemeSchema = z.object({
  id: z.string(),
  name: z.string(),
  scheme: z.enum(['dark', 'light']),
  colors: z.record(z.string(), z.string()),
  error: z.string().nullable(),
})

export const userThemesRequestSchema = z.object({ action: z.enum(['list', 'open-dir']) })
export const userThemesListResponseSchema = z.object({ dir: z.string(), themes: z.array(userThemeSchema) })

const normalizedRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
})

/** Pergunta sobre a tela: recorte opcional e tarjas, em coordenadas 0..1 do quadro inteiro. */
export const screenAskRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('capture') }),
  z.object({ action: z.literal('cancel') }),
  z.object({
    action: z.literal('ask'),
    question: z.string().trim().min(1).max(500),
    crop: normalizedRectSchema.nullable(),
    redactions: z.array(normalizedRectSchema).max(24),
  }),
])
export const screenAskCaptureSchema = z.object({ preview: z.string(), width: z.number(), height: z.number() })

const bridgeViewSchema = z.object({ enabled: z.boolean(), tokenSet: z.boolean(), allowed: z.array(z.string()) })
export const acpPresetSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(60),
  label: z.string().max(120).optional(),
  model: z.string().max(256).optional(),
  mode: z.string().max(256).optional(),
  args: z.array(z.string().max(1024)).max(32).optional(),
  env: z.record(z.string(), z.string()).optional(),
  envKeys: z.array(z.string()).optional(),
})

export const acpProjectOverrideSchema = z.object({
  cwd: z.string().min(1).max(4096),
  agentId: z.string().max(40).nullable().optional(),
  preset: z.string().max(40).nullable().optional(),
  model: z.string().max(256).nullable().optional(),
  mode: z.string().max(256).nullable().optional(),
})

export const acpAgentSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(60),
  command: z.string().trim().min(1).max(1024),
  args: z.array(z.string().max(1024)).max(32),
  defaultModel: z.string().max(256).nullable().optional(),
  defaultMode: z.string().max(256).nullable().optional(),
  defaultPreset: z.string().max(40).nullable().optional(),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
  envAllowlist: z.array(z.string().max(128)).max(64).nullable().optional(),
  env: z.record(z.string(), z.string()).optional(),
  envKeys: z.array(z.string()).optional(),
  presets: z.array(acpPresetSchema).max(16).optional(),
})

/** Aba Integrações: nunca traz o valor de um segredo, só se ele está definido. */
export const integrationsViewSchema = z.object({
  api: z.object({ enabled: z.boolean(), port: z.number().int(), tokenSet: z.boolean() }),
  webhooks: z.array(z.object({ id: z.string(), url: z.string(), events: z.array(z.string()) })),
  telegram: bridgeViewSchema,
  discord: bridgeViewSchema,
  acpAgents: z.array(acpAgentSchema),
  acpDefaultAgent: z.string().max(40).nullable().optional(),
  acpProjects: z.array(acpProjectOverrideSchema).max(64).optional(),
  applyError: z.string().nullable().optional(),
  /** Só na resposta de `add-webhook`: o segredo aparece uma vez, para configurar quem recebe. */
  secret: z.string().optional(),
})

export const integrationsRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get') }),
  z.object({ action: z.literal('reveal-api-token') }),
  z.object({ action: z.literal('rotate-api-token') }),
  z.object({ action: z.literal('save-api'), enabled: z.boolean(), port: z.number().int().min(1024).max(65535) }),
  z.object({
    action: z.literal('add-webhook'),
    url: z.string().url().max(2048),
    events: z.array(z.enum(['notification', 'assistant.message'])).min(1),
  }),
  z.object({ action: z.literal('remove-webhook'), id: z.string().max(64) }),
  z.object({ action: z.literal('test-webhook'), id: z.string().max(64) }),
  z.object({
    action: z.literal('save-bridge'),
    kind: z.enum(['telegram', 'discord']),
    enabled: z.boolean(),
    token: z.string().max(256).nullable(),
    allowed: z.array(z.string().max(32)).max(50),
  }),
  z.object({ action: z.literal('save-agents'), agents: z.array(acpAgentSchema).max(8) }),
  z.object({
    action: z.literal('save-acp-settings'),
    defaultAgent: z.string().max(40).nullable().optional(),
    projects: z.array(acpProjectOverrideSchema).max(64).optional(),
  }),
])

export type IntegrationsView = z.infer<typeof integrationsViewSchema>
export type IntegrationsRequest = z.infer<typeof integrationsRequestSchema>
export type AcpAgent = z.infer<typeof acpAgentSchema>
export type NormalizedRect = z.infer<typeof normalizedRectSchema>
export type ScreenAskCapture = z.infer<typeof screenAskCaptureSchema>
export type UserTheme = z.infer<typeof userThemeSchema>
export type UserThemesListResponse = z.infer<typeof userThemesListResponseSchema>

export const DESKTOP_INTEGRATIONS_ROUTES = {
  userThemes: {
    channel: DESKTOP_INVOKE_CHANNELS.UserThemes,
    namespace: 'runtime',
    requestSchema: userThemesRequestSchema,
    responseSchema: z.union([userThemesListResponseSchema, z.object({ ok: z.literal(true), path: z.string() })]),
  },
  integrations: {
    channel: DESKTOP_INVOKE_CHANNELS.Integrations,
    namespace: 'runtime',
    requestSchema: integrationsRequestSchema,
    responseSchema: z.union([
      integrationsViewSchema,
      z.object({ token: z.string() }),
      z.object({ ok: z.literal(true) }),
    ]),
  },
  screenAsk: {
    channel: DESKTOP_INVOKE_CHANNELS.ScreenAsk,
    namespace: 'runtime',
    requestSchema: screenAskRequestSchema,
    responseSchema: z.union([
      screenAskCaptureSchema,
      z.object({ answer: z.string() }),
      z.object({ ok: z.literal(true) }),
    ]),
  },
} as const
