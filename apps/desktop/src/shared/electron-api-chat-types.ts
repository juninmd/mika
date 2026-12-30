import type {
  ChatAttachment,
  ChatAttachmentPreview,
  ChatMessageSource,
  CrisisRegion,
  PluginUiCatalog,
  ToolResult,
  UsageMetadata,
  VTuberExpression,
} from '@mika/sdk/contracts'
import type { ToolCallOrigin } from '@mika/sdk/svc/events'
import type { DesktopHealthStatus } from './desktop-health-status'

export type ToolCatalogItem = {
  name: string
  description?: string
  inputSchema?: {
    type: string
    properties: Record<string, { type: string; description: string; enum?: string[] }>
    required?: string[]
  }
  pluginId: string
  requiresWindow: boolean
}

export type ChatSessionSummary = {
  id: string
  title: string
  messageCount: number
  updatedAt: number
}

export type ChatSessionsResponse = {
  sessions: ChatSessionSummary[]
  activeSessionId: string
}

export type ChatSessionMutationResponse = ChatSessionsResponse & {
  session: ChatSessionSummary
}

export type ChatRuntimeApi = {
  getHealth: () => Promise<{
    status: DesktopHealthStatus
    uptime: number
    features: number
    settingsTabs: number
    tools: number

    version: string

    packaged: boolean
    updateChannel: 'steam' | 'direct'
    /** Mic and screen paused from the tray or Ctrl+Shift+F9. */
    sensesPaused?: boolean
    /** Deadline (epoch ms) of the active speech mute, or `0` when she can speak. */
    speechMutedUntilMs?: number
    bootstrap: {
      coreMinimumReady: boolean
      pluginsReady: boolean
      degraded: boolean
      errors: string[]
    }
    capabilities: {
      hasLLM: boolean
      canSpeak: boolean
      canListenAudio: boolean
      canSeeScreen: boolean
      canUseTerminal: boolean
      canLearn: boolean
      plugins: number
    }
  }>
  sendChatMessage: (
    message: string,
    attachments?: ChatAttachment[],
    source?: ChatMessageSource,
    attachmentPreviews?: ChatAttachmentPreview[],
  ) => Promise<{
    id: string
    content: string
    toolCount: number
    /** A backup provider answered instead of the configured one: the localized warning to show. */
    notice?: string
    /** Addresses of the photos she sent with this reply (`getSelfie`). */
    photos?: string[]
    /** `assistant` = she replied; `system` = the turn failed and `content` is the error message. */
    role?: string
    crisisRegion?: CrisisRegion
  }>
  getChatHistory: () => Promise<{
    messages: Array<{
      id: string
      role: string
      content: string
      timestamp: number
      source?: ChatMessageSource
      attachmentPreviews?: ChatAttachmentPreview[]
    }>
  }>
  /** Bounded cross-session search for Ctrl+K Recall; each hit carries the conversation that owns it. */
  searchChatSessions: (limit?: number) => Promise<{
    messages: Array<{
      id: string
      role: string
      content: string
      timestamp: number
      sessionId: string
      sessionTitle: string
    }>
  }>
  clearChatHistory: () => Promise<{ success: boolean }>
  /** Cuts the active conversation from the chosen message onward (edit and resend / regenerate). */
  truncateChatFromMessage: (messageId: string) => Promise<{ success: boolean; removed: number }>
  listChatSessions: () => Promise<ChatSessionsResponse>
  createChatSession: (title?: string) => Promise<ChatSessionMutationResponse>
  switchChatSession: (sessionId: string) => Promise<ChatSessionMutationResponse>
  renameChatSession: (sessionId: string, title: string) => Promise<ChatSessionMutationResponse>
  deleteChatSession: (sessionId: string) => Promise<ChatSessionsResponse>
  cancelChatMessage: () => Promise<{ success: boolean }>
  /** Gives the message to the turn that is running. Resolves when she read it, or with `taken: false` when that turn ended first. */
  steerChatMessage: (message: string) => Promise<{ taken: boolean; crisisRegion?: CrisisRegion }>
  /** "Report this response": saves `reports/<ts>.json` on this computer (response text, model, persona) and returns its path. Nothing is sent. */
  reportChatResponse: (content: string) => Promise<{ file: string }>
  transcribeAudio: (payload: {
    /** PCM16 mono cru; atravessa o IPC como corpo binário (`mika_transcribe_pcm`). */
    audio: Uint8Array
    mimeType?: string
    language?: string
  }) => Promise<{ success: boolean; data?: { text: string }; error?: string }>
  /**
   * Fim de turno semântico (Smart Turn v3.2, opt-in `voice.smartTurnEnabled`): recebe o mesmo PCM16
   * mono 16 kHz do transcribe e diz se a frase terminou. `probability` é `null` nos fallbacks; o
   * chamador deve tratar `complete: true` como "pode encerrar" e `false` como "continue ouvindo".
   */
  classifyTurnEnd: (payload: { audio: Uint8Array; mimeType?: string }) => Promise<{
    complete: boolean
    probability: number | null
    latencyMs: number
    reason: 'probability' | 'shortAudio' | 'modelUnavailable' | 'classifierError' | 'disabled'
  }>
  /**
   * Silence-by-voice fast path (specs/08-gamer-companion.md, "Silêncio é feature"): checked BEFORE
   * a final transcript is sent as a chat turn. A matched command mutes/unmutes instantly on the
   * Rust side (same `MuteSpeech` bus event the shortcut and the `voice` tool publish) and the
   * caller must NOT forward that utterance to `sendChatMessage`.
   */
  checkSilenceCommand: (payload: { text: string }) => Promise<{ matched: boolean; muted?: boolean }>
  /** Drops the sentences still being synthesized: emptying the renderer's audio queue alone lets her resume. */
  stopSpeaking: () => Promise<{ success: boolean }>
  /** Mutes speech for the shortcut's 15-minute window, or clears it (`false`). */
  setSpeechMute: (muted: boolean) => Promise<{ success: boolean; muted: boolean; untilMs: number | null }>

  sendVadAudio: (payload: { samples: Float32Array | number[]; amplitude: number; playing?: boolean }) => void
  getTools: () => Promise<{ tools: ToolCatalogItem[] }>
  getToolsByPlugin: (pluginId: string) => Promise<{ tools: ToolCatalogItem[] }>
  getPluginUi: () => Promise<PluginUiCatalog>
  executeTool: <T = unknown>(
    name: string,
    args: Record<string, unknown>,
    origin?: ToolCallOrigin,
  ) => Promise<ToolResult<T>>
  onTTSAudio: (
    callback: (payload: {
      audio: string
      mimeType: string
      words?: Array<{ word: string; offset_ms: number; duration_ms: number }>
      delivery?: 'normal' | 'shout'
      /** What this audio says. */
      text?: string
      /** The pose tags that open the sentence, on its first chunk only. */
      cue?: string | null
    }) => void,
  ) => () => void
  onChatStreamChunk: (callback: (payload: { text: string; origin?: ToolCallOrigin }) => void) => () => void
  onChatThinkingStart: (callback: (payload: { userContent: string; origin?: ToolCallOrigin }) => void) => () => void
  onChatThinkingStop: (callback: (payload: Record<string, never>) => void) => () => void
  onAssistantMessage: (
    callback: (payload: {
      content: string
      timestamp: number
      usage?: UsageMetadata
      topic?: string
      photos?: string[]
    }) => void,
  ) => () => void
  onAvatarExpression: (callback: (payload: { expression: VTuberExpression; intensity?: number }) => void) => () => void
  onToolCall: (
    callback: (payload: { name: string; args: unknown; callId?: string; at?: number; origin?: ToolCallOrigin }) => void,
  ) => () => void
  onToolResult: (
    callback: (payload: {
      name: string
      result: unknown
      callId?: string
      durationMs?: number
      success?: boolean
      origin?: ToolCallOrigin
    }) => void,
  ) => () => void
  onScreenObservation: (
    callback: (payload: {
      analysis: string
      foregroundApp?: { title?: string; processName?: string }
      isLikelyGame?: boolean
      isFunny?: boolean
      memeContext?: string
      at?: number
      reading?: { provider: string; model: string; durationMs: number }
    }) => void,
  ) => () => void
}
