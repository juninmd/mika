import type { SelfieOp } from '@mika/sdk/contracts'
import { DESKTOP_EVENT_CHANNELS, DESKTOP_INVOKE_CHANNELS } from '@mika/sdk/contracts'
import type { SelfieRuntimeApi } from '../../shared/electron-api-selfie-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { onChannel } from './mika-runtime-channel'

const request = (payload: SelfieOp) => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.Selfie, payload)

export function createSelfieRuntimeApi(): SelfieRuntimeApi {
  return {
    onSelfieRequest: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.SelfieRequest, callback),
    deliverSelfie: async (id, photo) => void (await request({ op: 'deliver', id, photo })),
    failSelfie: async (id, error) => void (await request({ op: 'fail', id, error })),
    getSelfie: async (address) => ((await request({ op: 'look', address })) as { photo: string | null }).photo,
  }
}
