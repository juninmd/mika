import type {
  AgentPluginsDoneResponse,
  AgentPluginsInspectResponse,
  AgentPluginsInstallResponse,
  AgentPluginsListResponse,
  ConfigChangeEvent,
  ExtensionsInspectResponse,
  ExtensionsInstallResponse,
  ExtensionsListResponse,
  ExtensionsRemoveResponse,
  FeatureSettingsDeclaration,
  LLMModelCatalogItem,
  McpOpenConfigDirResponse,
  McpServerRemoveResponse,
  McpServerSaveResponse,
  McpServersListResponse,
  McpServerTestResponse,
  SkillsListResponse,
  SkillsOpenDirResponse,
} from '@mika/sdk/contracts'
import { DESKTOP_EVENT_CHANNELS, DESKTOP_INVOKE_CHANNELS } from '@mika/sdk/contracts'
import type { PromptSummaryPayload, SettingsRuntimeApi } from '../../shared/electron-api-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { onChannel } from './mika-runtime-channel'

export function createSettingsRuntimeApi(): SettingsRuntimeApi {
  return {
    getSettingsDeclarations: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SettingsDeclarations) as Promise<{
        declarations: FeatureSettingsDeclaration[]
      }>,
    getSettingsConfig: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SettingsGetAll) as Promise<{ config: Record<string, unknown> }>,
    getUiPrefs: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SettingsUiPrefs) as Promise<{
        locale?: string
        theme?: string
      }>,
    saveSetting: (path: string, value: unknown) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SettingsSet, { path, value }) as Promise<{
        success: boolean
        change: ConfigChangeEvent
      }>,
    getPrompts: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.PromptsList) as Promise<{ prompts: PromptSummaryPayload[] }>,
    savePrompt: (payload: { namespace: string; key: string; text: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.PromptsSave, payload) as Promise<{
        ok: boolean
        reset: boolean
        droppedPlaceholders: string[]
        error?: string
      }>,
    resetPrompt: (payload: { namespace: string; key: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.PromptsReset, payload) as Promise<{ ok: boolean; error?: string }>,
    getLlmModels: (payload: { provider?: string; apiKey?: string; baseUrl?: string; kind?: 'chat' | 'embedding' }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.LlmModels, payload) as Promise<{ models: LLMModelCatalogItem[] }>,
    getElevenLabsVoices: (payload: { apiKey: string }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ElevenLabsVoices, payload) as Promise<{
        ok: boolean
        voices?: unknown[]
        error?: string
      }>,
    testPlugin: (payload: {
      tabId?: string
      pluginId?: string
      groupPrefix?: string
      prompt?: string
      config?: Record<string, unknown>
    }) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.PluginTest, payload) as Promise<{
        ok: boolean
        status?: number
        message?: string
      }>,
    prepareWizardAsset: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.WizardPrepareAsset, payload) as Promise<{
        success: boolean
        message?: string
        skipped?: boolean
      }>,
    festiveSpeak: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.FestiveSpeak, payload) as Promise<{ text: string }>,
    wizardReact: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.WizardReact, payload) as Promise<{ text: string }>,
    onConfigChanged: (callback: (change: ConfigChangeEvent) => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.ConfigChanged, callback),
    getMcpServers: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpServersList) as Promise<McpServersListResponse>,
    saveMcpServer: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpServerSave, payload) as Promise<McpServerSaveResponse>,
    removeMcpServer: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpServerRemove, payload) as Promise<McpServerRemoveResponse>,
    testMcpServer: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpServerTest, payload) as Promise<McpServerTestResponse>,
    mcpOAuth: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpOAuth, payload) as Promise<McpServerRemoveResponse>,
    openMcpConfigDir: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.McpOpenConfigDir) as Promise<McpOpenConfigDirResponse>,
    onMcpServersChanged: (callback: () => void) =>
      onChannel(DESKTOP_EVENT_CHANNELS.McpServersChanged, () => callback()),
    getSkills: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SkillsList) as Promise<SkillsListResponse>,
    openSkillsDir: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.SkillsOpenDir) as Promise<SkillsOpenDirResponse>,
    inspectExtension: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ExtensionsInspect, payload) as Promise<ExtensionsInspectResponse>,
    installExtension: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ExtensionsInstall, payload) as Promise<ExtensionsInstallResponse>,
    getExtensions: () => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ExtensionsList) as Promise<ExtensionsListResponse>,
    removeExtension: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.ExtensionsRemove, payload) as Promise<ExtensionsRemoveResponse>,
    inspectAgentPlugin: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.AgentPluginsInspect, payload) as Promise<AgentPluginsInspectResponse>,
    installAgentPlugin: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.AgentPluginsInstall, payload) as Promise<AgentPluginsInstallResponse>,
    getAgentPlugins: () =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.AgentPluginsList) as Promise<AgentPluginsListResponse>,
    toggleAgentPlugin: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.AgentPluginsToggle, payload) as Promise<AgentPluginsDoneResponse>,
    removeAgentPlugin: (payload) =>
      ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.AgentPluginsRemove, payload) as Promise<AgentPluginsDoneResponse>,
  }
}
