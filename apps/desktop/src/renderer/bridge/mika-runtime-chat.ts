import type {
  ChatAttachment,
  ChatAttachmentPreview,
  ChatMessageSource,
  PluginUiCatalog,
  UsageMetadata,
  VTuberExpression,
} from '@mika/sdk/contracts'
import { DESKTOP_EVENT_CHANNELS, DESKTOP_INVOKE_CHANNELS, DESKTOP_SEND_CHANNELS } from '@mika/sdk/contracts'
import type { ToolCallOrigin } from '@mika/sdk/svc/events'
import type { ChatRuntimeApi, ToolCatalogItem } from '../../shared/electron-api-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { onChannel, onOwnChannel } from './mika-runtime-channel'

export function createChatRuntimeApi(): ChatRuntimeApi {
  return {
    getHealth: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.GetHealth),
    sendChatMessage: (
      message: string,
      attachments?: ChatAttachment[],
      source?: ChatMessageSource,
      attachmentPreviews?: ChatAttachmentPreview[],
    ) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSend, {
        message,
        attachments,
        source,
        ...(attachmentPreviews?.length ? { attachmentPreviews } : {}),
      }),
    getChatHistory: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatHistory),
    searchChatSessions: (limit?: number) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSearchSessions, limit === undefined ? {} : { limit }),
    clearChatHistory: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatClear),
    truncateChatFromMessage: (messageId: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatTruncateFrom, { messageId }),
    listChatSessions: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSessionList),
    createChatSession: (title?: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSessionCreate, title === undefined ? {} : { title }),
    switchChatSession: (sessionId: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSessionSwitch, { sessionId }),
    renameChatSession: (sessionId: string, title: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSessionRename, { sessionId, title }),
    deleteChatSession: (sessionId: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSessionDelete, { sessionId }),
    cancelChatMessage: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatCancel),
    steerChatMessage: (message: string) => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatSteer, { message }),
    reportChatResponse: (content: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ChatReport, { content }) as Promise<{ file: string }>,
    transcribeAudio: (payload: { audio: Uint8Array; mimeType?: string; language?: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VoiceTranscribe, payload),
    classifyTurnEnd: (payload: { audio: Uint8Array; mimeType?: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VoiceSmartTurn, payload) as Promise<{
        complete: boolean
        probability: number | null
        latencyMs: number
        reason: 'probability' | 'shortAudio' | 'modelUnavailable' | 'classifierError' | 'disabled'
      }>,
    checkSilenceCommand: (payload: { text: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VoiceSilenceCommand, payload) as Promise<{
        matched: boolean
        muted?: boolean
      }>,
    stopSpeaking: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VoiceStopSpeaking) as Promise<{ success: boolean }>,
    setSpeechMute: (muted: boolean) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VoiceMuteSpeech, { muted }) as Promise<{
        success: boolean
        muted: boolean
        untilMs: number | null
      }>,

    sendVadAudio: (payload: { samples: Float32Array | number[]; amplitude: number; playing?: boolean }) => {
      ipcRenderer.send(DESKTOP_SEND_CHANNELS.VoiceVadAudio, payload)
    },
    executeTool: (name: string, args: Record<string, unknown>, origin?: ToolCallOrigin) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ToolExecute, { name, args, origin }),
    getTools: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ToolsList) as Promise<{ tools: ToolCatalogItem[] }>,
    getToolsByPlugin: (pluginId: string) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ToolsListByPlugin, { pluginId }) as Promise<{
        tools: ToolCatalogItem[]
      }>,
    getPluginUi: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.PluginUiCatalog) as Promise<PluginUiCatalog>,
    onTTSAudio: (
      callback: (payload: {
        audio: string
        mimeType: string
        words?: Array<{ word: string; offset_ms: number; duration_ms: number }>
        delivery?: 'normal' | 'shout'
      }) => void,
    ) => onChannel(DESKTOP_EVENT_CHANNELS.TtsAudio, callback),
    onChatStreamChunk: (callback: (payload: { text: string; origin?: ToolCallOrigin }) => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.ChatStreamChunk, callback),
    onChatThinkingStart: (callback: (payload: { userContent: string; origin?: ToolCallOrigin }) => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.ChatThinkingStart, callback),
    onChatThinkingStop: (callback: (payload: Record<string, never>) => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.ChatThinkingStop, callback),
    onAssistantMessage: (
      callback: (payload: {
        content: string
        timestamp: number
        usage?: UsageMetadata
        topic?: string
        photos?: string[]
      }) => void,
    ) => onChannel(DESKTOP_EVENT_CHANNELS.ChatAssistantMessage, callback),
    onAvatarExpression: (callback: (payload: { expression: VTuberExpression }) => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.AvatarExpression, callback),
    onToolCall: (
      callback: (payload: {
        name: string
        args: unknown
        callId?: string
        at?: number
        origin?: ToolCallOrigin
      }) => void,
    ) => onChannel(DESKTOP_EVENT_CHANNELS.ChatToolCall, callback),
    onToolResult: (
      callback: (payload: {
        name: string
        result: unknown
        callId?: string
        durationMs?: number
        success?: boolean
        origin?: ToolCallOrigin
      }) => void,
    ) => onChannel(DESKTOP_EVENT_CHANNELS.ChatToolResult, callback),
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
    ) => onOwnChannel(DESKTOP_EVENT_CHANNELS.VisionScreenObservation, callback),
  }
}
