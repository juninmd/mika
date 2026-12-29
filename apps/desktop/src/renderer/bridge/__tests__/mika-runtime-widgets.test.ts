import { DESKTOP_INVOKE_CHANNELS } from '@mika/sdk/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererInvoke } from './ipc-fakes'

vi.mock('../../../shared/tauri-renderer-runtime', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => ipcRendererInvoke(...args),
    on: vi.fn(),
    off: vi.fn(),
  },
}))

describe('mika-runtime-widgets', () => {
  let mod: typeof import('../mika-runtime-widgets')

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    mod = await import('../mika-runtime-widgets')
  })

  it('pinWidget asks the widgets channel to pin and unpin a card', async () => {
    ipcRendererInvoke.mockResolvedValue({ ok: true })
    const api = mod.createWidgetsRuntimeApi()
    await api.pinWidget('quote', true)
    expect(ipcRendererInvoke).toHaveBeenCalledWith(DESKTOP_INVOKE_CHANNELS.Widgets, {
      op: 'pin',
      surfaceId: 'quote',
      pinned: true,
    })
    await api.pinWidget('quote', false)
    expect(ipcRendererInvoke).toHaveBeenLastCalledWith(DESKTOP_INVOKE_CHANNELS.Widgets, {
      op: 'pin',
      surfaceId: 'quote',
      pinned: false,
    })
  })
})
