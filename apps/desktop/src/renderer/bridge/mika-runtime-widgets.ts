import type { WidgetsBatch, WidgetsRequest } from '@mika/sdk/contracts'
import { DESKTOP_EVENT_CHANNELS, DESKTOP_INVOKE_CHANNELS } from '@mika/sdk/contracts'
import type { WidgetsRuntimeApi } from '../../shared/electron-api-widgets-types'
import { ipcRenderer } from '../../shared/tauri-renderer-runtime'
import { onChannel } from './mika-runtime-channel'

const request = (payload: WidgetsRequest) => ipcRenderer.invoke(DESKTOP_INVOKE_CHANNELS.Widgets, payload)

export function createWidgetsRuntimeApi(): WidgetsRuntimeApi {
  return {
    getWidgets: () => request({ op: 'snapshot' }) as Promise<WidgetsBatch>,
    onWidgets: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.WidgetsMessages, callback),
    resizeWidgets: async (height) => void (await request({ op: 'resize', height })),
    dismissWidget: async (surfaceId) => void (await request({ op: 'dismiss', surfaceId })),
    holdWidget: async (surfaceId, held) => void (await request({ op: 'hold', surfaceId, held })),
    sendWidgetMessage: async (message) => void (await request({ op: 'send', message })),
    openWidgetUrl: async (url) => void (await request({ op: 'open-url', url })),
    onWidgetReply: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.WidgetsReply, callback),
  }
}
