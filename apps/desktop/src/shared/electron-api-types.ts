import type { ChatRuntimeApi } from './electron-api-chat-types'
import type { EventsRuntimeApi } from './electron-api-events-types'
import type { AcpRuntimeApi, IntegrationsRuntimeApi } from './electron-api-integrations-types'
import type { SelfieRuntimeApi } from './electron-api-selfie-types'
import type { SettingsRuntimeApi } from './electron-api-settings-types'
import type { SystemRuntimeApi } from './electron-api-system-types'
import type { WidgetsRuntimeApi } from './electron-api-widgets-types'
import type { PluginRpcRequest, PluginRpcResponse } from './plugin-rpc-contract'

/** Prévia de um card de personagem importado; nada é gravado até o usuário aplicar. */
export type CharacterCardPreview = {
  name: string
  persona: string
  /** The first line, then the alternatives the author wrote. */
  greetings: string[]
  examples: string
  systemPrompt: string
  /** `post_history_instructions`: what the author wants read again before every reply. */
  finalReminder: string
  creatorNotes: string
  tags: string[]
  /** `character_book`, as topic notes. */
  notes: CharacterCardNote[]
  skippedNotes: number
  /** Card fields that went over the limit and were shortened. */
  cut: string[]
  /** The card names the user and nobody told the app what to call them yet. */
  needsUserName: boolean
}

export type CharacterCardNote = {
  title: string
  keys: string[]
  alsoKeys: string[]
  content: string
  always: boolean
  enabled: boolean | null
}

export type { ChatRuntimeApi, ToolCatalogItem } from './electron-api-chat-types'
export type {
  BrainProactiveThoughtPayload,
  EventsRuntimeApi,
  GameChangedPayload,
  GameStoppedPayload,
  TtsFallbackPayload,
} from './electron-api-events-types'
export type { AcpRuntimeApi, IntegrationsRuntimeApi } from './electron-api-integrations-types'
export type { PromptSummaryPayload, SettingsRuntimeApi } from './electron-api-settings-types'
export type { RendererLogEntry, SystemRuntimeApi } from './electron-api-system-types'

export type MikaRuntimeApi = ChatRuntimeApi &
  SettingsRuntimeApi &
  EventsRuntimeApi &
  SystemRuntimeApi &
  IntegrationsRuntimeApi &
  WidgetsRuntimeApi &
  SelfieRuntimeApi &
  AcpRuntimeApi

/** Transparent margin around her area in the avatar window (`free_stage.rs`), in CSS px; zero when it is off. */
export type StageMargin = { bleedX: number; bleedY: number }

export type ElectronShellNamespace = {
  openSettings: () => void
  /** "Pausar mic e tela": o mesmo interruptor da bandeja e do Ctrl+Shift+F9; resolve o novo estado pausado. */
  toggleSenses?: () => Promise<boolean>
  window?: {
    close: () => void
    toggleAlwaysOnTop: () => Promise<boolean>
    /** Flips fullscreen on the avatar window (persisted as `app.fullscreen`); resolves to the new state. */
    toggleFullscreen?: () => Promise<boolean>
    isFullscreen?: () => Promise<boolean>
    onFullscreenChange?: (callback: (payload: { fullscreen: boolean }) => void) => () => void
    /** Mini mode (head only, bottom-left corner; persisted as `app.miniMode`). Idempotent on purpose. */
    setMiniMode?: (on: boolean) => Promise<void>
    isMiniMode?: () => Promise<boolean>
    onMiniModeChange?: (callback: (payload: { mini: boolean }) => void) => () => void
    /** Edge dock over a fullscreen app (`dock_discreet.rs`): hide and let every click through. */
    onDiscreetChange?: (callback: (payload: { discreet: boolean }) => void) => () => void
    getStage?: () => Promise<StageMargin>
    /** Resizes her area from its bottom right corner; the margin comes on top. */
    setStageSize?: (width: number, height: number) => Promise<{ width: number; height: number }>
    onStageChange?: (callback: (margin: StageMargin) => void) => () => void
    setIgnoreMouseEvents: (ignore: boolean) => void
    moveBy: (deltaX: number, deltaY: number) => void
    startDrag?: () => void
    onMouseMove: (
      callback: (pos: { x: number; y: number; insideX: number; insideY: number; isInside: boolean }) => void,
    ) => () => void
  }
  autoLaunch?: {
    get: () => Promise<boolean>
    set: (val: boolean) => Promise<void>
  }
  shortcuts?: {
    onToggleInput: (callback: () => void) => () => void
    onToggleMic: (callback: () => void) => () => void
    /** F8 held (`true`) / released (`false`), from `shortcuts.rs` — no focus needed. */
    onPushToTalk: (callback: (pressed: boolean) => void) => () => void
    /** Ctrl+Shift+Space: open the compact chat and the mic without taking focus (`shortcuts.rs`). */
    onDockTalk?: (callback: () => void) => () => void
  }
  pluginViews?: {
    open: (payload: { pluginId: string; viewId: string }) => Promise<void>
  }
  pluginRpc: (request: PluginRpcRequest) => Promise<PluginRpcResponse>

  system?: {
    preventSleep: (enabled: boolean) => Promise<{ ok: boolean }>
    /** Opens an allowlisted https link (key pages, help) in the default browser. */
    openExternal?: (url: string) => Promise<void>
    /** Opens the app data or logs folder in the OS file manager; resolves to its real path. */
    revealPath?: (kind: 'data' | 'logs') => Promise<{ path: string }>
    /** Native picker for a .vrm or .model3.json, copied into the profile; null when cancelled. */
    importAvatarModel?: () => Promise<{ modelPath: string } | null>
    importCharacterCard?: () => Promise<CharacterCardPreview | null>
    /** Quits the whole app (tray "Quit" sequence), not just the calling window. */
    quit?: () => Promise<void>
  }
}

export type ElectronShellApi = {
  platform: string
  versions: {
    node: string
    chrome: string
    electron: string
  }
  runtime: MikaRuntimeApi
  shell: ElectronShellNamespace
}
