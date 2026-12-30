import { z } from 'zod'
import { CHAT_ATTACHMENT_MIME_TYPES, CRISIS_REGIONS } from './types/runtime-types'

export const emptyPayloadSchema = z.undefined()
export const voidResponseSchema = z.undefined()

export const desktopPluginViewRequestSchema = z.object({
  pluginId: z.string().min(1),
  viewId: z.string().min(1),
})

export const desktopBootstrapStatusSchema = z.object({
  coreMinimumReady: z.boolean(),
  pluginsReady: z.boolean(),
  degraded: z.boolean(),
  errors: z.array(z.string()),
})

export const desktopCapabilitiesSchema = z.object({
  hasLLM: z.boolean(),
  canSpeak: z.boolean(),
  canListenAudio: z.boolean(),
  canSeeScreen: z.boolean(),
  canUseTerminal: z.boolean(),
  canLearn: z.boolean(),
  plugins: z.number().int().nonnegative(),
})

export const desktopHealthSchema = z.object({
  status: z.enum(['degraded', 'ok', 'starting', 'initializing']),
  uptime: z.number().int().nonnegative(),
  features: z.number().int().nonnegative(),
  settingsTabs: z.number().int().nonnegative(),
  tools: z.number().int().nonnegative(),

  version: z.string().min(1),
  packaged: z.boolean(),
  /** Quem atualiza o binário: cliente Steam (build `--features steam`) ou updater do Tauri. */
  updateChannel: z.enum(['steam', 'direct']),
  bootstrap: desktopBootstrapStatusSchema,
  capabilities: desktopCapabilitiesSchema,
  /** Mic e tela pausados (bandeja ou Ctrl+Shift+F9); o HUD lê no boot, o evento só chega na troca. */
  sensesPaused: z.boolean().optional(),
  /** Prazo (epoch ms) do silêncio de fala em vigor; `0` ou ausente quando ela pode falar. */
  speechMutedUntilMs: z.number().int().nonnegative().optional(),
})

/** Ids e motivos espelham `Model::id`/`Reason::as_str` (Rust `modules/inference/accel.rs`, que lê este arquivo). */
export const inferenceModelIdSchema = z.enum([
  'whisperEncoder',
  'whisperDecoder',
  'nemotron',
  'parakeet',
  'supertonic',
  'kokoro',
  'silero',
  'smartTurn',
  'yamnet',
  'e5',
])
export const inferenceReasonSchema = z.enum([
  'userCpu',
  'tinyModel',
  'perToken',
  'noGpu',
  'userGpu',
  'measuredCpu',
  'economy',
  'gaming',
  'battery',
  'accelerated',
  'gpuFailed',
])

/** Aceleração dos modelos ONNX: preferência, EP de GPU deste build e o que cada carga de fato usou. */
export const inferenceAccelerationSchema = z.object({
  preference: z.enum(['auto', 'gpu', 'cpu']),
  gpuProvider: z.string().nullable(),
  models: z.array(
    z.object({
      id: inferenceModelIdSchema,
      requested: z.enum(['gpu', 'cpu']),
      provider: z.string(),
      reason: inferenceReasonSchema,
      error: z.string().nullable(),
    }),
  ),
})

export type InferenceAcceleration = z.infer<typeof inferenceAccelerationSchema>

export const powerProfileSchema = z.object({
  profile: z.enum(['auto', 'economy', 'quality']),
  state: z.enum(['active', 'idle', 'gaming', 'battery']),
  ceiling: z.enum(['full', 'reduced', 'eco']),
  backgroundScale: z.number().int().positive(),
  visionScale: z.number().int().positive(),
  onnxThreads: z.number().int().positive(),
  acceleration: inferenceAccelerationSchema,
})

/** Governador de energia (Rust `modules/system/governor`): perfil escolhido, estado detectado e orçamento. */
export type PowerProfileState = z.infer<typeof powerProfileSchema>

export const desktopPowerStateSchema = powerProfileSchema.partial().extend({
  onBatteryPower: z.boolean(),
})

export const memoryProcessKindSchema = z.enum([
  'backend',
  'webview-renderer',
  'webview-gpu',
  'webview-utility',
  'webview-manager',
  'webview-other',
  'child',
])

export const desktopMemoryUsageSchema = z.object({
  machine: z.object({ totalMB: z.number(), usedMB: z.number() }),
  totalMB: z.number(),
  processes: z.array(
    z.object({ pid: z.number(), name: z.string(), kind: memoryProcessKindSchema, memoryMB: z.number() }),
  ),
  models: z.array(z.object({ id: z.string(), loaded: z.boolean(), idleSeconds: z.number().nullable() })),
  unloadAfterSeconds: z.number().nullable(),
})

/** Memória da Mika por processo e por modelo carregado (Rust `modules/system/memory_usage`). */
export type DesktopMemoryUsage = z.infer<typeof desktopMemoryUsageSchema>

export { CHAT_ATTACHMENT_MIME_TYPES }
export const CHAT_MAX_ATTACHMENTS = 4
export const CHAT_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024

export const CHAT_MAX_PDF_BYTES = 30 * 1024 * 1024
export const CHAT_PDF_MIME_TYPE = 'application/pdf'

const base64Of = (maxBytes: number) =>
  z
    .string()
    .min(1)
    .max(Math.ceil(maxBytes / 3) * 4)

const chatImageAttachmentSchema = z.object({
  type: z.literal('image'),
  mimeType: z.enum(CHAT_ATTACHMENT_MIME_TYPES),
  /** Raw base64 image content (no `data:` prefix). */
  data: base64Of(CHAT_MAX_ATTACHMENT_BYTES),
})

const chatPdfAttachmentSchema = z
  .object({
    type: z.literal('pdf'),
    name: z.string().max(255),
    path: z.string().min(1).max(4096).optional(),
    data: base64Of(CHAT_MAX_PDF_BYTES).optional(),
  })
  .refine(({ path, data }) => (path === undefined) !== (data === undefined), 'send the path or the data')

export const chatAttachmentSchema = z.discriminatedUnion('type', [chatImageAttachmentSchema, chatPdfAttachmentSchema])

const CHAT_MAX_ATTACHMENT_PREVIEW_BYTES = 100 * 1024
const CHAT_MAX_ATTACHMENT_PREVIEW_TOTAL_BYTES = 400 * 1024
const CHAT_MAX_ATTACHMENT_PREVIEW_BASE64 = Math.ceil(CHAT_MAX_ATTACHMENT_PREVIEW_BYTES / 3) * 4
const CHAT_PREVIEW_DATA_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/

const attachmentPreviewDataUrlSchema = z
  .string()
  .max(CHAT_MAX_ATTACHMENT_PREVIEW_BASE64 + 'data:image/jpeg;base64,'.length)
  .refine((value) => {
    const match = CHAT_PREVIEW_DATA_URL.exec(value)
    const payload = match?.[1]
    if (!payload || payload.length % 4 !== 0) return false
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
    const bytes = (payload.length / 4) * 3 - padding
    return bytes > 0 && bytes <= CHAT_MAX_ATTACHMENT_PREVIEW_BYTES
  }, 'prévia de imagem inválida')

export const chatAttachmentPreviewSchema = z.object({
  mimeType: z.enum(CHAT_ATTACHMENT_MIME_TYPES),
  preview: attachmentPreviewDataUrlSchema,
})

function totalAttachmentPreviewBytes(previews: ReadonlyArray<{ preview: string }>): number {
  return previews.reduce((total, { preview }) => {
    const payload = CHAT_PREVIEW_DATA_URL.exec(preview)?.[1] ?? ''
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
    return total + ((payload.length / 4) * 3 - padding)
  }, 0)
}

// The schema decides what crosses IPC: an undeclared field is silently dropped even with a correct handler/type.
export const chatMessageSourceSchema = z.enum(['voice', 'text'])

export const desktopChatSendRequestSchema = z.object({
  message: z.string(),
  attachments: z.array(chatAttachmentSchema).max(CHAT_MAX_ATTACHMENTS).optional(),
  attachmentPreviews: z
    .array(chatAttachmentPreviewSchema)
    .max(CHAT_MAX_ATTACHMENTS)
    .refine(
      (items) => totalAttachmentPreviewBytes(items) <= CHAT_MAX_ATTACHMENT_PREVIEW_TOTAL_BYTES,
      'prévias acima do teto total',
    )
    .optional(),
  source: chatMessageSourceSchema.optional(),
})

export const desktopChatSendResponseSchema = z.object({
  id: z.string().min(1),
  content: z.string(),
  toolCount: z.number().int().nonnegative(),
  /** `assistant` = she replied; `system` = the turn failed and `content` is the error message. */
  role: z.string().min(1),
  /** Set when the user's message carried a self-harm signal (`brain/crisis.rs`): the UI shows the crisis-resources card for this region. */
  crisisRegion: z.enum(CRISIS_REGIONS).optional(),
  /** Set when a backup provider answered instead of the configured one: the localized warning to show. */
  notice: z.string().optional(),
  /** Addresses of the photos she sent with this reply (`mika-selfie:…`). */
  photos: z.array(z.string()).optional(),
})

export const desktopChatHistoryResponseSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      content: z.string(),
      timestamp: z.number(),
      source: chatMessageSourceSchema.optional(),
      attachmentPreviews: z.array(chatAttachmentPreviewSchema).max(CHAT_MAX_ATTACHMENTS).optional(),
    }),
  ),
})

export const CHAT_SEARCH_SESSION_LIMIT_MAX = 50

export const desktopChatSearchSessionsRequestSchema = z.object({
  /** Maximum number of most-recent conversations to search (Rust also caps messages per session at 200). */
  limit: z.number().int().min(1).max(CHAT_SEARCH_SESSION_LIMIT_MAX).optional(),
})

export const desktopChatSearchSessionsResponseSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      content: z.string(),
      timestamp: z.number(),
      sessionId: z.string().min(1).max(128),
      sessionTitle: z.string().min(1).max(80),
    }),
  ),
})

// "Report this response": writes `reports/<ts>.json` locally (response text + model + persona; never screen, audio or the user's message).
export const desktopChatReportRequestSchema = z.object({
  content: z.string().min(1).max(20000),
})

export const desktopChatReportResponseSchema = z.object({
  /** Absolute path of the report file, shown to the user so they can hand it to whoever they choose. */
  file: z.string().min(1),
})

export const desktopChatCancelResponseSchema = z.object({
  success: z.boolean(),
})

export const desktopChatSteerRequestSchema = z.object({
  message: z.string().trim().min(1).max(20000),
})

export const desktopChatSteerResponseSchema = z.object({
  /** `true`: she read it in the turn that was running. `false`: that turn ended first, so send it as its own. */
  taken: z.boolean(),
  crisisRegion: z.enum(CRISIS_REGIONS).optional(),
})

export const desktopChatClearResponseSchema = z.object({
  success: z.boolean(),
})

const hasControlChar = (value: string): boolean =>
  [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0
    return code < 32 || code === 127
  })

export const desktopChatTruncateFromRequestSchema = z.object({
  messageId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .refine((value) => !hasControlChar(value), 'messageId inválido'),
})

export const desktopChatTruncateFromResponseSchema = z.object({
  success: z.boolean(),
  removed: z.number().int().nonnegative(),
})

const chatSessionTitleSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => [...value].length <= 80, 'título da conversa acima de 80 caracteres')

export const desktopChatSessionSchema = z.object({
  id: z.string().min(1).max(128),
  title: chatSessionTitleSchema,
  messageCount: z.number().int().nonnegative(),
  updatedAt: z.number().nonnegative(),
})

export const desktopChatSessionsResponseSchema = z.object({
  sessions: z.array(desktopChatSessionSchema),
  activeSessionId: z.string().min(1).max(128),
})

export const desktopChatSessionMutationResponseSchema = desktopChatSessionsResponseSchema.extend({
  session: desktopChatSessionSchema,
})

export const desktopChatSessionCreateRequestSchema = z.object({
  title: chatSessionTitleSchema.optional(),
})

export const desktopChatSessionRequestSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
})

export const desktopChatSessionRenameRequestSchema = desktopChatSessionRequestSchema.extend({
  title: chatSessionTitleSchema,
})

// ~5min de PCM16 mono a 16kHz — espelha `MAX_AUDIO_BYTES`
// (`apps/desktop/src-tauri/src/modules/voice/transcribe.rs`). Os dois lados têm de rejeitar o
// mesmo payload oversized: sem o teto aqui, um cliente TS confiaria no schema e só descobriria
// o teto na resposta de erro do Rust. O PCM atravessa o IPC como corpo binário (`mika_transcribe_pcm`).
const MAX_AUDIO_BYTES = 5 * 60 * 16_000 * 2

export const desktopTranscribeRequestSchema = z.object({
  audio: z
    .instanceof(Uint8Array)
    .refine((audio) => audio.byteLength > 0 && audio.byteLength <= MAX_AUDIO_BYTES, 'áudio vazio ou acima do teto'),
  mimeType: z.string().optional(),
  language: z.string().optional(),
})

export const desktopTranscribeResponseSchema = z.object({
  success: z.boolean(),
  // `music`: the music gate (`voice/music_gate.rs`) dropped the utterance as background music.
  data: z.object({ text: z.string(), music: z.boolean().optional() }).optional(),
  error: z.string().optional(),
})

/**
 * Fim de turno (`voice:smart-turn`): mesmo PCM16 mono 16 kHz do transcribe, atravessando o IPC como
 * corpo binário (`mika_smart_turn_pcm`). O Rust só usa os últimos 8 s.
 */
export const desktopSmartTurnRequestSchema = z.object({
  audio: z
    .instanceof(Uint8Array)
    .refine((audio) => audio.byteLength > 0 && audio.byteLength <= 60 * 16_000 * 2, 'áudio vazio ou acima do teto'),
  mimeType: z.string().optional(),
})

export const smartTurnReasonSchema = z.enum([
  'probability',
  'shortAudio',
  'modelUnavailable',
  'classifierError',
  'disabled',
])

export const desktopSmartTurnResponseSchema = z.object({
  complete: z.boolean(),
  probability: z.number().min(0).max(1).nullable(),
  latencyMs: z.number().int().nonnegative(),
  reason: smartTurnReasonSchema,
})

export const desktopSettingsDeclarationsResponseSchema = z.object({
  declarations: z.array(z.unknown()),
})

export const desktopSettingsConfigResponseSchema = z.object({
  config: z.record(z.string(), z.unknown()),
})

/**
 * Appearance preferences every window needs — locale and theme. Nothing else goes here.
 * A brand-new profile already gets the OS language written by the Rust shell on first boot
 * (`config/locale.rs::seed_first_run`), so `locale` is always the language to show.
 */
export const desktopSettingsUiPrefsResponseSchema = z.object({
  locale: z.string().optional(),
  theme: z.string().optional(),
})

export const desktopSettingsSetRequestSchema = z.object({
  path: z.string(),
  value: z.unknown(),
})

export const desktopConfigChangeSchema = z.object({
  path: z.string(),
  value: z.unknown(),
  previousValue: z.unknown().optional(),
  source: z.string(),
  timestamp: z.number(),

  accepted: z.boolean().optional(),
  rejectedReason: z.string().optional(),
})

export const desktopSettingsSetResponseSchema = z.object({
  success: z.boolean(),
  change: desktopConfigChangeSchema,
  error: z.string().optional(),
})
