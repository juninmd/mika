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
    pinWidget: async (surfaceId, pinned) => void (await request({ op: 'pin', surfaceId, pinned })),
    sendWidgetMessage: async (message, data) => void (await request({ op: 'send', message, data })),
    keepWidgetData: async (surfaceId, data) => void (await request({ op: 'filled', surfaceId, data })),
    callWidgetTool: async (call) => void (await request({ op: 'call-tool', ...call })),
    openWidgetUrl: async (url) => void (await request({ op: 'open-url', url })),
    getWidgetPicture: async (address) =>
      ((await request({ op: 'picture', address })) as { picture: string | null }).picture,
    onWidgetReply: (callback) => onChannel(DESKTOP_EVENT_CHANNELS.WidgetsReply, callback),
  }
}
