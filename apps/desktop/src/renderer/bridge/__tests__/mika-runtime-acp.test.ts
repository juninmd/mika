import { DESKTOP_ACP_COMMANDS, DESKTOP_EVENT_CHANNELS } from '@mika/sdk/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererOff, ipcRendererOn } from './ipc-fakes'

const invokeTauriCommand = vi.fn()
vi.mock('../../../shared/tauri-renderer-runtime', () => ({
  invokeTauriCommand: (...args: unknown[]) => invokeTauriCommand(...args),
  ipcRenderer: {
    invoke: vi.fn(),
    send: vi.fn(),
    // Not `on`: these go to every owner window, and `on` would hear the other window's copy too.
    onOwn: (...args: unknown[]) => ipcRendererOn(...args),
    off: (...args: unknown[]) => ipcRendererOff(...args),
    setMaxListeners: vi.fn(),
  },
}))

describe('ACP runtime bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    invokeTauriCommand.mockResolvedValue({ ok: true })
  })

  it('maps every ACP invoke helper to its direct Tauri command and request payload', async () => {
    const { createAcpRuntimeApi } = await import('../mika-runtime-acp')
    const api = createAcpRuntimeApi()
    await api.probeAcpAgent({ agentId: 'claude' })
    await api.pickAcpFolder({ startIn: '/tmp' })
    await api.pickAcpFiles({ startIn: '/tmp' })
    await api.listAcpSessions()
    await api.getAcpSessionHistory('s1')
    await api.createAcpSession({ cwd: '/tmp/project' })
    await api.resumeAcpSession({ sessionId: 's1' })
    await api.promptAcpSession({ sessionId: 's1', text: 'oi' })
    await api.setAcpSessionConfig({ sessionId: 's1', model: 'opus' })
    await api.cancelAcpSession('s1')
    await api.closeAcpSession('s1')
    await api.renameAcpSession('s1', 'Frete')
    await api.deleteAcpSession('s1')
    await api.continueAcpTask('s1', 'agora os testes')
    await api.resolveAcpPermission({ requestId: 'r1', optionId: 'allow_once' })

    expect(invokeTauriCommand.mock.calls).toEqual([
      [DESKTOP_ACP_COMMANDS.ProbeAgent, { request: { agentId: 'claude' } }],
      [DESKTOP_ACP_COMMANDS.PickFolder, { request: { startIn: '/tmp' } }],
      [DESKTOP_ACP_COMMANDS.PickFiles, { request: { startIn: '/tmp' } }],
      [DESKTOP_ACP_COMMANDS.SessionList],
      [DESKTOP_ACP_COMMANDS.SessionHistory, { request: { sessionId: 's1' } }],
      [DESKTOP_ACP_COMMANDS.SessionCreate, { request: { cwd: '/tmp/project' } }],
      [DESKTOP_ACP_COMMANDS.SessionResume, { request: { sessionId: 's1' } }],
      [DESKTOP_ACP_COMMANDS.SessionPrompt, { request: { sessionId: 's1', text: 'oi' } }],
      [DESKTOP_ACP_COMMANDS.SessionSetConfig, { request: { sessionId: 's1', model: 'opus' } }],
      [DESKTOP_ACP_COMMANDS.SessionCancel, { request: { sessionId: 's1' } }],
      [DESKTOP_ACP_COMMANDS.SessionClose, { request: { sessionId: 's1' } }],
      [DESKTOP_ACP_COMMANDS.SessionRename, { request: { sessionId: 's1', title: 'Frete' } }],
      [DESKTOP_ACP_COMMANDS.SessionDelete, { request: { sessionId: 's1' } }],
      [DESKTOP_ACP_COMMANDS.TaskContinue, { request: { sessionId: 's1', text: 'agora os testes' } }],
      [DESKTOP_ACP_COMMANDS.PermissionResponse, { request: { requestId: 'r1', optionId: 'allow_once' } }],
    ])
  })

  it('subscribes to isolated ACP streaming and permission channels', async () => {
    const { createAcpRuntimeApi } = await import('../mika-runtime-acp')
    const api = createAcpRuntimeApi()
    const update = vi.fn()
    const permission = vi.fn()
    const offUpdate = api.onAcpSessionUpdate(update)
    const offPermission = api.onAcpPermissionRequest(permission)

    expect(ipcRendererOn).toHaveBeenCalledWith(DESKTOP_EVENT_CHANNELS.AcpSessionUpdate, expect.any(Function))
    expect(ipcRendererOn).toHaveBeenCalledWith(DESKTOP_EVENT_CHANNELS.AcpPermissionRequest, expect.any(Function))
    expect(DESKTOP_EVENT_CHANNELS.AcpSessionUpdate).not.toContain('chat:')
    expect(DESKTOP_EVENT_CHANNELS.AcpPermissionRequest).not.toContain('tts')

    const updateListener = ipcRendererOn.mock.calls[0]?.[1] as (event: unknown, payload: unknown) => void
    updateListener(undefined, { kind: 'agent_message_chunk', text: 'hi', sessionId: 's1' })
    expect(update).toHaveBeenCalledWith({ kind: 'agent_message_chunk', text: 'hi', sessionId: 's1' })

    offUpdate()
    offPermission()
    expect(ipcRendererOff).toHaveBeenCalledTimes(2)
  })
})
