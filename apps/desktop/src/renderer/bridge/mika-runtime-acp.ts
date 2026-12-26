import type {
  AcpCreateSessionRequest,
  AcpPermissionResponseRequest,
  AcpPickedFile,
  AcpProbeAgentRequest,
  AcpProbeResult,
  AcpResumeSessionRequest,
  AcpSessionHistory,
  AcpSessionMetadata,
  AcpSessionPromptRequest,
  AcpSessionPromptResponse,
  AcpSetSessionConfigRequest,
} from '@mika/sdk/contracts'
import { DESKTOP_ACP_COMMANDS, DESKTOP_EVENT_CHANNELS } from '@mika/sdk/contracts'
import type { AcpRuntimeApi } from '../../shared/electron-api-integrations-types'
import { invokeTauriCommand } from '../../shared/tauri-renderer-runtime'
import { onChannel, onOwnChannel } from './mika-runtime-channel'

/** Direct Tauri commands for ACP (`src-tauri/src/modules/integrations/acp/commands.rs`). */
export function createAcpRuntimeApi(): AcpRuntimeApi {
  return {
    probeAcpAgent: (request: AcpProbeAgentRequest) =>
      invokeTauriCommand<AcpProbeResult>(DESKTOP_ACP_COMMANDS.ProbeAgent, { request }),
    pickAcpFolder: (request: { startIn?: string }) =>
      invokeTauriCommand<string | null>(DESKTOP_ACP_COMMANDS.PickFolder, { request }),
    pickAcpFiles: (request: { startIn?: string }) =>
      invokeTauriCommand<AcpPickedFile[]>(DESKTOP_ACP_COMMANDS.PickFiles, { request }),
    listAcpSessions: () => invokeTauriCommand<{ sessions: AcpSessionMetadata[] }>(DESKTOP_ACP_COMMANDS.SessionList),
    getAcpSessionHistory: (sessionId: string) =>
      invokeTauriCommand<AcpSessionHistory>(DESKTOP_ACP_COMMANDS.SessionHistory, { request: { sessionId } }),
    createAcpSession: (request: AcpCreateSessionRequest) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionCreate, { request }),
    resumeAcpSession: (request: AcpResumeSessionRequest) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionResume, { request }),
    promptAcpSession: (request: AcpSessionPromptRequest) =>
      invokeTauriCommand<AcpSessionPromptResponse>(DESKTOP_ACP_COMMANDS.SessionPrompt, { request }),
    setAcpSessionConfig: (request: AcpSetSessionConfigRequest) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionSetConfig, { request }),
    cancelAcpSession: (sessionId: string) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionCancel, { request: { sessionId } }),
    closeAcpSession: (sessionId: string) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionClose, { request: { sessionId } }),
    renameAcpSession: (sessionId: string, title: string) =>
      invokeTauriCommand<AcpSessionMetadata>(DESKTOP_ACP_COMMANDS.SessionRename, { request: { sessionId, title } }),
    deleteAcpSession: (sessionId: string) =>
      invokeTauriCommand<{ ok: true }>(DESKTOP_ACP_COMMANDS.SessionDelete, { request: { sessionId } }),
    continueAcpTask: (sessionId: string, text: string) =>
      invokeTauriCommand<{ ok: true }>(DESKTOP_ACP_COMMANDS.TaskContinue, { request: { sessionId, text } }),
    resolveAcpPermission: (request: AcpPermissionResponseRequest) =>
      invokeTauriCommand<{ resolved: boolean }>(DESKTOP_ACP_COMMANDS.PermissionResponse, { request }),
    onAcpFilesDragged: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.AcpFilesDragged, callback),
    onAcpSessionUpdate: (callback) => onOwnChannel(DESKTOP_EVENT_CHANNELS.AcpSessionUpdate, callback),
    onAcpPermissionRequest: (callback) => onOwnChannel(DESKTOP_EVENT_CHANNELS.AcpPermissionRequest, callback),
  }
}
