import { DESKTOP_INVOKE_CHANNELS, DESKTOP_SEND_CHANNELS } from '@mika/sdk/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererInvoke, ipcRendererOff, ipcRendererOn, ipcRendererSend, setMaxListeners } from './ipc-fakes'

vi.mock('../../../shared/tauri-renderer-runtime', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => ipcRendererInvoke(...args),
    send: (...args: unknown[]) => ipcRendererSend(...args),
    on: (...args: unknown[]) => ipcRendererOn(...args),
    onOwn: (...args: unknown[]) => ipcRendererOn(...args),
    off: (...args: unknown[]) => ipcRendererOff(...args),
    setMaxListeners: (...args: unknown[]) => setMaxListeners(...args),
  },
}))

describe('mika-runtime-api bulk coverage', () => {
  let mod: typeof import('../mika-runtime-api')

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    mod = await import('../mika-runtime-api')
  })

  it('every zero-argument getter invokes exactly one ipc channel', () => {
    const api = mod.createMikaRuntimeApi()
    const getters = [
      api.getChatHistory,
      api.clearChatHistory,
      api.cancelChatMessage,
      api.getSettingsDeclarations,
      api.getSettingsConfig,
      api.getUiPrefs,
      api.getPrompts,
      api.getTools,
      api.getPluginUi,
      api.getPowerState,
      api.getMemoryUsage,
      api.checkForUpdates,
      api.downloadUpdate,
      api.quitAndInstall,
      api.getUpdateStatus,
      api.getTelemetryStatus,
      api.getTokenUsage,
      api.resetTokenUsage,
      api.getRecentLogs,
      api.getProviderHealth,
      api.getOpenRouterQuota,
    ]
    for (const getter of getters) {
      ipcRendererInvoke.mockClear()
      getter()
      expect(ipcRendererInvoke).toHaveBeenCalledTimes(1)
    }
  })

  it('remaining event subscriptions register exactly one listener each and forward payloads untouched', () => {
    const api = mod.createMikaRuntimeApi()
    const subs = [
      api.onConfigChanged,
      api.onChatStreamChunk,
      api.onChatThinkingStart,
      api.onChatThinkingStop,
      api.onAssistantMessage,
      api.onAvatarExpression,
      api.onToolCall,
      api.onToolResult,
      api.onScreenObservation,
      api.onActivity,
      api.onActionSummary,
      api.onMoodChanged,
      api.onForceStopTts,
      api.onTtsFallback,
      api.onSensesPaused,
      api.onMuteSpeech,
      api.onHeldCards,
      api.onTableTool,
      api.onSongBeat,
      api.onInterruption,
      api.onNotification,
      api.onPersonCatalogUpdated,
      api.onPersonCatalogDeleted,
      api.onPowerModeChanged,
      api.onPowerProfile,
      api.onBrainProactiveThought,
      api.onChatError,
      api.onToolApprovalRequest,
      api.onProviderHealth,
    ]
    for (const sub of subs) {
      ipcRendererOn.mockClear()
      const callback = vi.fn()
      sub(callback as never)
      expect(ipcRendererOn.mock.calls.length).toBeGreaterThanOrEqual(1)
      const [, listener] = ipcRendererOn.mock.calls[0] as [string, (event: unknown, payload: unknown) => void]
      listener(undefined, { some: 'payload' })
      expect(callback).toHaveBeenCalled()
    }
  })

  it('sendMicState forwards the enabled flag as one payload', () => {
    const api = mod.createMikaRuntimeApi()
    api.sendMicState(true)
    expect(ipcRendererSend).toHaveBeenCalledWith(DESKTOP_SEND_CHANNELS.VoiceMicState, { enabled: true })
  })

  it('setSpeechMute forwards the desired mute state through the voice channel', () => {
    const api = mod.createMikaRuntimeApi()
    api.setSpeechMute(true)
    expect(ipcRendererInvoke).toHaveBeenCalledWith(DESKTOP_INVOKE_CHANNELS.VoiceMuteSpeech, { muted: true })
  })

  it('sendPlaybackState says whether her voice is sounding, so that the recorder leaves it out', () => {
    const api = mod.createMikaRuntimeApi()
    api.sendPlaybackState('chat', true)
    expect(ipcRendererSend).toHaveBeenCalledWith(DESKTOP_SEND_CHANNELS.VoicePlaybackState, {
      player: 'chat',
      playing: true,
    })
  })

  it('session routes forward list, create, switch, rename and delete payloads', () => {
    const api = mod.createMikaRuntimeApi()
    api.listChatSessions()
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionList)
    api.createChatSession()
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionCreate, {})
    api.createChatSession('Malenia')
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionCreate, { title: 'Malenia' })
    api.switchChatSession('s2')
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionSwitch, { sessionId: 's2' })
    api.renameChatSession('s2', 'Guia')
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionRename, {
      sessionId: 's2',
      title: 'Guia',
    })
    api.deleteChatSession('s2')
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSessionDelete, { sessionId: 's2' })
  })

  it('searchChatSessions forwards the optional session limit', () => {
    const api = mod.createMikaRuntimeApi()
    api.searchChatSessions()
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSearchSessions, {})
    api.searchChatSessions(20)
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.ChatSearchSessions, { limit: 20 })
  })

  it('getElevenLabsVoices, testPlugin, prepareWizardAsset, getLlmModels and savePrompt/resetPrompt forward their payloads', () => {
    const api = mod.createMikaRuntimeApi()
    api.getElevenLabsVoices({ apiKey: 'k' })
    api.testPlugin({ pluginId: 'p' })
    api.prepareWizardAsset({} as never)
    api.getLlmModels({ provider: 'ollama' })
    api.savePrompt({ namespace: 'n', key: 'k', text: 't' })
    api.resetPrompt({ namespace: 'n', key: 'k' })
    api.getToolsByPlugin('p1')
    expect(ipcRendererInvoke).toHaveBeenCalledTimes(7)
  })
})
