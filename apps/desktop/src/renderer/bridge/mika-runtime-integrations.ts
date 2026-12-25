import type {
  GlobalShortcutsReply,
  IntegrationsView,
  ScreenAskCapture,
  SkillSuggestion,
  UserThemesListResponse,
  VisionReading,
  VisionWatchStatus,
} from '@mika/sdk/contracts'
import { DESKTOP_EVENT_CHANNELS, DESKTOP_INVOKE_CHANNELS } from '@mika/sdk/contracts'
import type { IntegrationsRuntimeApi } from '../../shared/electron-api-integrations-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { onChannel } from './mika-runtime-channel'

const learn = (action: 'pending' | 'save' | 'dismiss') =>
  ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SkillsLearn, { action })

export function createIntegrationsRuntimeApi(): IntegrationsRuntimeApi {
  return {
    getUserThemes: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.UserThemes, { action: 'list' }) as Promise<UserThemesListResponse>,
    openUserThemesDir: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.UserThemes, { action: 'open-dir' }) as Promise<{
        ok: true
        path: string
      }>,
    onUserThemesChanged: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.UserThemesChanged, () => callback()),
    onPromptSuggestion: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.ChatPromptSuggestion, callback),
    getSkillSuggestion: async () => {
      const reply = (await learn('pending')) as { suggestion: SkillSuggestion | null }
      return reply.suggestion
    },
    saveSkillSuggestion: async () => void (await learn('save')),
    dismissSkillSuggestion: async () => void (await learn('dismiss')),
    onSkillSuggestion: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.SkillSuggestion, callback),
    captureScreenForAsk: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ScreenAsk, { action: 'capture' }) as Promise<ScreenAskCapture>,
    askAboutScreen: async (request) => {
      const reply = (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ScreenAsk, { action: 'ask', ...request })) as {
        answer: string
      }
      return reply.answer
    },
    getVisionHistory: async () => {
      const reply = (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VisionMonitor, { action: 'history' })) as {
        observations: VisionReading[]
      }
      return reply.observations
    },
    getVisionWatchStatus: async () => {
      const reply = (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VisionMonitor, { action: 'status' })) as {
        status?: VisionWatchStatus | null
      }
      return reply.status ?? null
    },
    clearVisionHistory: async () =>
      void (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.VisionMonitor, { action: 'clear' })),
    cancelScreenAsk: async () =>
      void (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ScreenAsk, { action: 'cancel' })),
    onScreenAskOpen: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.ScreenAskOpen, callback),
    globalShortcuts: (request) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.GlobalShortcuts, request) as Promise<GlobalShortcutsReply>,
    integrations: (request) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.Integrations, request) as Promise<IntegrationsView>,
    revealApiToken: async () => {
      const reply = (await ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.Integrations, {
        action: 'reveal-api-token',
      })) as {
        token: string
      }
      return reply.token
    },
    onExternalUserMessage: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.ChatExternalMessage, callback),
  }
}
