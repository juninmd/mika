import type { MikaRuntimeApi } from '../../shared/electron-api-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { createAcpRuntimeApi } from './mika-runtime-acp'
import { createChatRuntimeApi } from './mika-runtime-chat'
import { createEventsRuntimeApi } from './mika-runtime-events'
import { createIntegrationsRuntimeApi } from './mika-runtime-integrations'
import { createSelfieRuntimeApi } from './mika-runtime-selfie'
import { createSettingsRuntimeApi } from './mika-runtime-settings'
import { createSystemRuntimeApi } from './mika-runtime-system'
import { createWidgetsRuntimeApi } from './mika-runtime-widgets'

export { sendRendererLog } from './mika-runtime-channel'

ipcRenderer.setMaxListeners(20)

export function createMikaRuntimeApi(): MikaRuntimeApi {
  return {
    ...createChatRuntimeApi(),
    ...createSettingsRuntimeApi(),
    ...createEventsRuntimeApi(),
    ...createSystemRuntimeApi(),
    ...createIntegrationsRuntimeApi(),
    ...createAcpRuntimeApi(),
    ...createWidgetsRuntimeApi(),
    ...createSelfieRuntimeApi(),
  }
}
