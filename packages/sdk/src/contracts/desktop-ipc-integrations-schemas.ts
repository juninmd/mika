import { z } from 'zod'
import { DESKTOP_ACP_COMMANDS, DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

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
/** Monitor ao Vivo: leituras de tela desta sessão, só em memória. */
export const visionMonitorRequestSchema = z.object({ action: z.enum(['history', 'clear', 'status']) })
export const visionReadingSchema = z.object({
  analysis: z.string(),
  foregroundApp: z.object({ title: z.string().nullish(), processName: z.string().nullish() }).optional(),
  isLikelyGame: z.boolean().optional(),
  isFunny: z.boolean().optional(),
  memeContext: z.string().optional(),
  people: z
    .array(z.object({ name: z.string(), type: z.string().nullish(), confidence: z.string().nullish() }))
    .optional(),
  reading: z.object({ provider: z.string(), model: z.string(), durationMs: z.number() }).optional(),
  at: z.number(),
})
/** Por que a última olhada periódica virou (ou não) uma observação. */
export const visionWatchStatusSchema = z.object({
  outcome: z.enum([
    'assistOff',
    'notDrawn',
    'providerBlocked',
    'captureRefused',
    'unchanged',
    'lowTextDensity',
    'nothingNotable',
    'observed',
    'commentsOff',
    'tenseGame',
    'analysisFailed',
    'noWindowProbe',
  ]),
  at: z.number(),
})
export const visionMonitorResponseSchema = z.object({
  observations: z.array(visionReadingSchema),
  status: visionWatchStatusSchema.nullish(),
})
export const screenAskCaptureSchema = z.object({ preview: z.string(), width: z.number(), height: z.number() })

const shortcutIdSchema = z.string().regex(/^[a-zA-Z]{1,40}$/)
/** Aba Atalhos: `record` solta as teclas globais enquanto a nova é gravada; `set` e `cancel` as devolvem. */
export const globalShortcutsRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({ action: z.literal('record') }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('reset') }),
  z.object({ action: z.literal('set'), id: shortcutIdSchema, accelerator: z.string().min(1).max(80) }),
  z.object({ action: z.literal('enable'), id: shortcutIdSchema, enabled: z.boolean() }),
])
/** `active: false` com `enabled: true` = o sistema recusou a tecla, em geral porque outro programa a usa. */
const globalShortcutStateSchema = z.object({
  id: z.string(),
  accelerator: z.string(),
  enabled: z.boolean(),
  active: z.boolean(),
})
const shortcutRefusalSchema = z.object({
  reason: z.enum(['invalid', 'needsModifier', 'reserved', 'taken', 'busy']),
  by: z.string().optional(),
})
export const globalShortcutsReplySchema = z.object({
  shortcuts: z.array(globalShortcutStateSchema),
  refusal: shortcutRefusalSchema.nullable(),
})

const bridgeViewSchema = z.object({
  enabled: z.boolean(),
  tokenSet: z.boolean(),
  allowed: z.array(z.string()),
  approvals: z.boolean(),
})

const optionalText = (max: number) => z.string().max(max).nullable().optional()
const timestampSchema = z.number().optional()

export const acpPresetSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(60),
  label: optionalText(120),
  model: optionalText(256),
  mode: optionalText(256),
  args: z.array(z.string().max(1024)).max(32).optional(),
  env: z.record(z.string(), z.string()).optional(),
  envKeys: z.array(z.string()).optional(),
})

export const acpProjectOverrideSchema = z.object({
  cwd: z.string().min(1).max(4096),
  agentId: optionalText(40),
  preset: optionalText(40),
  model: optionalText(256),
  mode: optionalText(256),
})

export const acpAgentSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(60),
  command: z.string().trim().min(1).max(1024),
  args: z.array(z.string().max(1024)).max(32),
  defaultModel: optionalText(256),
  defaultMode: optionalText(256),
  defaultPreset: optionalText(40),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
  envAllowlist: z.array(z.string().max(128)).max(64).nullable().optional(),
  env: z.record(z.string(), z.string()).optional(),
  envKeys: z.array(z.string()).optional(),
  presets: z.array(acpPresetSchema).max(16).optional(),
})

export const acpModelInfoSchema = z.object({
  id: z.string(),
  name: optionalText(256),
  description: optionalText(1024),
})

export const acpModeInfoSchema = z.object({
  id: z.string(),
  name: optionalText(256),
  description: optionalText(1024),
})

export const acpConfigOptionChoiceSchema = z.object({
  value: z.unknown(),
  name: optionalText(256),
  description: optionalText(1024),
})

export const acpConfigOptionSchema = z.object({
  id: z.string(),
  name: optionalText(256),
  description: optionalText(1024),
  category: optionalText(64),
  type: optionalText(64),
  currentValue: z.unknown().optional(),
  options: z.array(acpConfigOptionChoiceSchema).optional(),
})

export const acpSessionModelStateSchema = z.object({
  availableModels: z.array(acpModelInfoSchema).optional(),
  currentModelId: optionalText(256),
})

export const acpSessionModeStateSchema = z.object({
  availableModes: z.array(acpModeInfoSchema).optional(),
  currentModeId: optionalText(256),
})

export const acpHistorySummarySchema = z.object({
  eventCount: z.number().optional(),
  messageChars: z.number().optional(),
  lastUpdateKind: optionalText(128),
  lastToolCallTitle: optionalText(512),
  planSteps: z.number().optional(),
  lastReportPreview: optionalText(2048),
})

export const acpSessionMetadataSchema = z.object({
  id: z.string(),
  acpSessionId: z.string().optional(),
  agentId: z.string().optional(),
  agentName: z.string().optional(),
  cwd: z.string().optional(),
  title: z.string().nullable().optional(),
  model: optionalText(256),
  mode: optionalText(256),
  preset: optionalText(40),
  status: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  capabilities: z.record(z.string(), z.unknown()).optional(),
  models: acpSessionModelStateSchema.optional(),
  modes: acpSessionModeStateSchema.optional(),
  configOptions: z.array(acpConfigOptionSchema).optional(),
  historySummary: acpHistorySummarySchema.optional(),
  resumable: z.boolean().optional(),
  /** `delegate_code` task still running: its agent leaves when it ends. */
  background: z.boolean().optional(),
})

export const acpProbeAgentRequestSchema = z.object({
  agentId: optionalText(40),
  agent: acpAgentSchema.optional(),
  cwd: optionalText(4096),
  model: optionalText(256),
  mode: optionalText(256),
  preset: optionalText(40),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
})

export const acpProbeResultSchema = z.object({
  ok: z.boolean(),
  agentId: optionalText(40),
  agentName: optionalText(120),
  name: optionalText(256),
  version: optionalText(128),
  title: optionalText(256),
  protocolVersion: z.number().optional(),
  capabilities: z.record(z.string(), z.unknown()).optional(),
  loadSession: z.boolean().optional(),
  resumeSession: z.boolean().optional(),
  promptCapabilities: z.unknown().optional(),
  models: acpSessionModelStateSchema.optional(),
  modes: acpSessionModeStateSchema.optional(),
  configOptions: z.array(acpConfigOptionSchema).optional(),
  availableModels: z.array(acpModelInfoSchema).optional(),
  availableModes: z.array(acpModeInfoSchema).optional(),
  currentModelId: optionalText(256),
  currentModeId: optionalText(256),
  sessionId: optionalText(256),
  appliedModel: optionalText(256),
  appliedMode: optionalText(256),
  latencyMs: z.number().optional(),
  error: optionalText(4096),
})

export const acpCreateSessionRequestSchema = z.object({
  agentId: optionalText(40),
  preset: optionalText(40),
  cwd: z.string().trim().min(1).max(4096),
  model: optionalText(256),
  mode: optionalText(256),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
})

export const acpResumeSessionRequestSchema = z.object({
  sessionId: z.string().min(1).max(256),
  model: optionalText(256),
  mode: optionalText(256),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
})

export const ACP_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export const ACP_MAX_IMAGES = 5
export const ACP_MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const acpPromptImageSchema = z.object({
  mimeType: z.enum(ACP_IMAGE_TYPES),
  /** File content in base64. */
  data: z
    .string()
    .min(1)
    .max(Math.ceil(ACP_MAX_IMAGE_BYTES / 3) * 4),
  /** Thumbnail as a `data:` URL, the only part kept in the conversation. */
  preview: z.string().max(128 * 1024),
})

export const ACP_MAX_FILES = 10

/** A file the user picked or dropped; an image small enough to be sent also brings its content. */
export const acpPickedFileSchema = z.object({
  path: z.string().min(1),
  name: z.string(),
  image: acpPromptImageSchema.pick({ mimeType: true, data: true }).optional(),
})

export const acpFilesDraggedSchema = z.object({
  phase: z.enum(['over', 'leave', 'drop']),
  files: z.array(acpPickedFileSchema),
})

export const acpSessionPromptRequestSchema = z.object({
  sessionId: z.string().min(1).max(256),
  text: z.string().trim().min(1).max(20000),
  images: z.array(acpPromptImageSchema).max(ACP_MAX_IMAGES).optional(),
  /** Full paths. Images the agent cannot read as images are here too. */
  files: z
    .array(z.string().min(1))
    .max(ACP_MAX_FILES + ACP_MAX_IMAGES)
    .optional(),
  model: optionalText(256),
  mode: optionalText(256),
  timeoutSeconds: z.number().int().min(1).max(86400).nullable().optional(),
})

export const acpSessionPromptResponseSchema = z.object({
  sessionId: z.string(),
  acpSessionId: z.string(),
  agentId: z.string(),
  agentName: z.string(),
  model: optionalText(256),
  mode: optionalText(256),
  preset: optionalText(40),
  stopReason: z.string(),
  text: z.string(),
  cancelled: z.boolean(),
  durationMs: z.number(),
})

export const acpConfigOptionPatchSchema = z.object({
  configId: z.string().trim().min(1).max(128),
  value: z.unknown(),
})

export const acpSetSessionConfigRequestSchema = z.object({
  sessionId: z.string().min(1).max(256),
  model: optionalText(256),
  mode: optionalText(256),
  configOption: acpConfigOptionPatchSchema.optional(),
})

export const acpPermissionOptionSchema = z
  .object({
    optionId: z.string().min(1).max(128),
    name: optionalText(256),
    kind: optionalText(64),
  })
  .passthrough()

export const acpPermissionResponseRequestSchema = z.object({
  requestId: z.string().min(1).max(256),
  optionId: optionalText(128),
  cancelled: z.boolean().optional(),
})

export const acpPermissionResponseResultSchema = z.object({ resolved: z.boolean() })

export const acpPermissionRequestPayloadSchema = z
  .object({
    requestId: z.string(),
    sessionId: z.string(),
    acpSessionId: z.string().optional(),
    agentId: z.string().optional(),
    agentName: z.string().optional(),
    title: z.string(),
    kind: optionalText(64),
    arguments: z.unknown().optional(),
    diff: z.unknown().optional(),
    toolCall: z.record(z.string(), z.unknown()).optional(),
    options: z.array(acpPermissionOptionSchema),
    createdAt: timestampSchema,
  })
  .passthrough()

export const acpSessionUpdatePayloadSchema = z
  .object({
    kind: z.string(),
    text: z.string().optional(),
    sessionId: z.string(),
    acpSessionId: z.string().optional(),
    agentId: z.string().optional(),
    agentName: z.string().optional(),
    timestamp: timestampSchema,
    update: z.record(z.string(), z.unknown()).optional(),
    status: z.string().optional(),
    title: z.string().nullable().optional(),
    model: optionalText(256),
    mode: optionalText(256),
    preset: optionalText(40),
    error: z.string().optional(),
    stopReason: z.string().optional(),
    resumed: z.boolean().optional(),
    configOptions: z.array(acpConfigOptionSchema).optional(),
    /** Thumbnails of the images sent with a `user_prompt`. */
    images: z.array(z.string()).optional(),
    /** Names of the files sent with a `user_prompt`. */
    files: z.array(z.string()).optional(),
    /** Order of this event in the backend's log; `delegate_code` streams have none. */
    seq: z.number().optional(),
  })
  .passthrough()

/** Conversation kept in memory by the backend, for a window opened after it happened. */
export const acpSessionHistorySchema = z.object({
  events: z.array(acpSessionUpdatePayloadSchema),
  lastSeq: z.number(),
})

export const acpSessionListResponseSchema = z.object({ sessions: z.array(acpSessionMetadataSchema) })

export const acpSessionIdRequestSchema = z.object({ sessionId: z.string().min(1).max(256) })

/** An empty title gives the naming back to the agent. */
export const acpSessionRenameRequestSchema = acpSessionIdRequestSchema.extend({ title: z.string().max(200) })

/** Same size limit as `delegate_code`, which runs it (`delegate_tool.rs`). */
export const ACP_MAX_TASK_CHARS = 4000
export const acpTaskContinueRequestSchema = acpSessionIdRequestSchema.extend({
  text: z.string().trim().min(1).max(ACP_MAX_TASK_CHARS),
})

/** CLI de agente achado no PC (`integrations/acp/detect.rs`) e como a Mika o executa. */
export const acpDetectedAgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  command: z.string(),
  args: z.array(z.string()),
  via: z.enum(['native', 'adapter', 'npx', 'missing-node']),
  agentId: z.string().nullable(),
  envAllowlist: z.array(z.string()),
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
  acpAutoDetect: z.boolean().optional(),
  /** Só na resposta de `detect-agents`. */
  acpDetected: z.array(acpDetectedAgentSchema).optional(),
  applyError: z.string().nullable().optional(),
  /** Só na resposta de `add-webhook`: o segredo aparece uma vez, para configurar quem recebe. */
  secret: z.string().optional(),
})

export const DESKTOP_ACP_ROUTES = {
  probeAgent: {
    command: DESKTOP_ACP_COMMANDS.ProbeAgent,
    requestSchema: acpProbeAgentRequestSchema,
    responseSchema: acpProbeResultSchema,
  },
  sessionList: {
    command: DESKTOP_ACP_COMMANDS.SessionList,
    requestSchema: z.undefined(),
    responseSchema: acpSessionListResponseSchema,
  },
  sessionHistory: {
    command: DESKTOP_ACP_COMMANDS.SessionHistory,
    requestSchema: acpSessionIdRequestSchema,
    responseSchema: acpSessionHistorySchema,
  },
  sessionRename: {
    command: DESKTOP_ACP_COMMANDS.SessionRename,
    requestSchema: acpSessionRenameRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  sessionDelete: {
    command: DESKTOP_ACP_COMMANDS.SessionDelete,
    requestSchema: acpSessionIdRequestSchema,
    responseSchema: z.object({ ok: z.literal(true) }),
  },
  taskContinue: {
    command: DESKTOP_ACP_COMMANDS.TaskContinue,
    requestSchema: acpTaskContinueRequestSchema,
    responseSchema: z.object({ ok: z.literal(true) }),
  },
  sessionCreate: {
    command: DESKTOP_ACP_COMMANDS.SessionCreate,
    requestSchema: acpCreateSessionRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  sessionResume: {
    command: DESKTOP_ACP_COMMANDS.SessionResume,
    requestSchema: acpResumeSessionRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  sessionPrompt: {
    command: DESKTOP_ACP_COMMANDS.SessionPrompt,
    requestSchema: acpSessionPromptRequestSchema,
    responseSchema: acpSessionPromptResponseSchema,
  },
  sessionSetConfig: {
    command: DESKTOP_ACP_COMMANDS.SessionSetConfig,
    requestSchema: acpSetSessionConfigRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  sessionCancel: {
    command: DESKTOP_ACP_COMMANDS.SessionCancel,
    requestSchema: acpSessionIdRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  sessionClose: {
    command: DESKTOP_ACP_COMMANDS.SessionClose,
    requestSchema: acpSessionIdRequestSchema,
    responseSchema: acpSessionMetadataSchema,
  },
  permissionResponse: {
    command: DESKTOP_ACP_COMMANDS.PermissionResponse,
    requestSchema: acpPermissionResponseRequestSchema,
    responseSchema: acpPermissionResponseResultSchema,
  },
} as const

export const integrationsRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get') }),
  z.object({ action: z.literal('detect-agents') }),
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
    approvals: z.boolean(),
  }),
  z.object({ action: z.literal('save-agents'), agents: z.array(acpAgentSchema).max(8) }),
  z.object({
    action: z.literal('save-acp-settings'),
    defaultAgent: z.string().max(40).nullable().optional(),
    autoDetect: z.boolean().optional(),
    projects: z.array(acpProjectOverrideSchema).max(64).optional(),
  }),
])

export type IntegrationsView = z.infer<typeof integrationsViewSchema>
export type IntegrationsRequest = z.infer<typeof integrationsRequestSchema>
export type AcpAgent = z.infer<typeof acpAgentSchema>
export type AcpDetectedAgent = z.infer<typeof acpDetectedAgentSchema>
export type AcpPreset = z.infer<typeof acpPresetSchema>
export type AcpProjectOverride = z.infer<typeof acpProjectOverrideSchema>
export type AcpModelInfo = z.infer<typeof acpModelInfoSchema>
export type AcpModeInfo = z.infer<typeof acpModeInfoSchema>
export type AcpConfigOptionChoice = z.infer<typeof acpConfigOptionChoiceSchema>
export type AcpConfigOption = z.infer<typeof acpConfigOptionSchema>
export type AcpSessionModelState = z.infer<typeof acpSessionModelStateSchema>
export type AcpSessionModeState = z.infer<typeof acpSessionModeStateSchema>
export type AcpSessionMetadata = z.infer<typeof acpSessionMetadataSchema>
export type AcpProbeAgentRequest = z.infer<typeof acpProbeAgentRequestSchema>
export type AcpProbeResult = z.infer<typeof acpProbeResultSchema>
export type AcpCreateSessionRequest = z.infer<typeof acpCreateSessionRequestSchema>
export type AcpResumeSessionRequest = z.infer<typeof acpResumeSessionRequestSchema>
export type AcpPickedFile = z.infer<typeof acpPickedFileSchema>
export type AcpFilesDragged = z.infer<typeof acpFilesDraggedSchema>
export type AcpPromptImage = z.infer<typeof acpPromptImageSchema>
export type AcpSessionPromptRequest = z.infer<typeof acpSessionPromptRequestSchema>
export type AcpSessionPromptResponse = z.infer<typeof acpSessionPromptResponseSchema>
export type AcpConfigOptionPatch = z.infer<typeof acpConfigOptionPatchSchema>
export type AcpSetSessionConfigRequest = z.infer<typeof acpSetSessionConfigRequestSchema>
export type AcpPermissionOption = z.infer<typeof acpPermissionOptionSchema>
export type AcpPermissionResponseRequest = z.infer<typeof acpPermissionResponseRequestSchema>
export type AcpPermissionRequestPayload = z.infer<typeof acpPermissionRequestPayloadSchema>
export type AcpSessionHistory = z.infer<typeof acpSessionHistorySchema>
export type AcpSessionUpdatePayload = z.infer<typeof acpSessionUpdatePayloadSchema>
export type NormalizedRect = z.infer<typeof normalizedRectSchema>
export type VisionWatchStatus = z.infer<typeof visionWatchStatusSchema>
export type VisionReading = z.infer<typeof visionReadingSchema>
export type ScreenAskCapture = z.infer<typeof screenAskCaptureSchema>
export type GlobalShortcutsRequest = z.infer<typeof globalShortcutsRequestSchema>
export type GlobalShortcutState = z.infer<typeof globalShortcutStateSchema>
export type ShortcutRefusal = z.infer<typeof shortcutRefusalSchema>
export type GlobalShortcutsReply = z.infer<typeof globalShortcutsReplySchema>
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
  visionMonitor: {
    channel: DESKTOP_INVOKE_CHANNELS.VisionMonitor,
    namespace: 'runtime',
    requestSchema: visionMonitorRequestSchema,
    responseSchema: visionMonitorResponseSchema,
  },
  globalShortcuts: {
    channel: DESKTOP_INVOKE_CHANNELS.GlobalShortcuts,
    namespace: 'runtime',
    requestSchema: globalShortcutsRequestSchema,
    responseSchema: globalShortcutsReplySchema,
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
