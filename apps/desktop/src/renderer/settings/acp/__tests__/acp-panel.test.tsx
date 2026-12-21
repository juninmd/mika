// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const runtime = {
  integrations: vi.fn(),
  probeAcpAgent: vi.fn(),
  listAcpSessions: vi.fn(),
  createAcpSession: vi.fn(),
  resumeAcpSession: vi.fn(),
  promptAcpSession: vi.fn(),
  setAcpSessionConfig: vi.fn(),
  cancelAcpSession: vi.fn(),
  closeAcpSession: vi.fn(),
  resolveAcpPermission: vi.fn(),
  onAcpSessionUpdate: vi.fn<(callback: (payload: unknown) => void) => () => void>(),
  onAcpPermissionRequest: vi.fn<(callback: (payload: unknown) => void) => () => void>(),
}

vi.mock('../../../src/lib/shell-api', () => ({
  getElectronApi: () => ({ runtime }),
}))

const { useAcpStore } = await import('../../../src/store/useAcpStore')
const { AcpPanel } = await import('../settings')

const AGENT = {
  id: 'claude',
  name: 'Claude Code',
  command: 'claude-code-acp',
  args: [],
  defaultModel: 'sonnet',
  defaultMode: 'code',
  presets: [
    {
      id: 'opus',
      name: 'Opus',
      label: 'Opus preset',
      model: 'opus',
      mode: 'plan',
      args: ['--opus'],
      env: {},
      envKeys: [],
    },
  ],
  env: {},
  envKeys: [],
}

const view = {
  api: { enabled: false, port: 47615, tokenSet: false },
  webhooks: [],
  telegram: { enabled: false, tokenSet: false, allowed: [] },
  discord: { enabled: false, tokenSet: false, allowed: [] },
  acpAgents: [AGENT],
  acpDefaultAgent: 'claude',
  acpProjects: [{ cwd: '/tmp/project', agentId: null, preset: null, model: null, mode: null }],
}

const session = {
  id: 's1',
  acpSessionId: 'acp-1',
  agentId: 'claude',
  agentName: 'Claude Code',
  cwd: '/tmp/project',
  model: 'sonnet',
  mode: 'code',
  preset: null,
  status: 'ready',
  capabilities: { loadSession: true },
  models: {
    availableModels: [
      { id: 'sonnet', name: 'Sonnet' },
      { id: 'opus', name: 'Opus' },
    ],
    currentModelId: 'sonnet',
  },
  modes: {
    availableModes: [
      { id: 'code', name: 'Code' },
      { id: 'plan', name: 'Plan' },
    ],
    currentModeId: 'code',
  },
  configOptions: [],
  resumable: true,
}

function selectTrigger(labelText: string): HTMLButtonElement {
  const label = screen.getByText(labelText)
  const id = label.getAttribute('for')
  const button = id ? document.getElementById(id) : null
  if (!(button instanceof HTMLButtonElement)) throw new Error(`select trigger not found for ${labelText}`)
  return button
}

async function pickOption(labelText: string, optionName: string) {
  fireEvent.click(selectTrigger(labelText))
  const option = await screen.findByRole('option', { name: optionName })
  fireEvent.click(option)
}

describe('Coding Agents (ACP) screen', () => {
  beforeAll(async () => {
    setLocale('en-US')
    await whenLocaleReady()
  })
  afterAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    useAcpStore.getState().reset()
    runtime.integrations.mockResolvedValue(view)
    runtime.listAcpSessions.mockResolvedValue({ sessions: [] })
    runtime.onAcpSessionUpdate.mockReturnValue(vi.fn())
    runtime.onAcpPermissionRequest.mockReturnValue(vi.fn())
    runtime.resolveAcpPermission.mockResolvedValue({ resolved: true })
  })
  afterEach(() => cleanup())

  it('shows a clear empty state with a shortcut to Integrations when no agent is configured', async () => {
    runtime.integrations.mockResolvedValue({ ...view, acpAgents: [] })
    render(<AcpPanel />)
    expect(await screen.findByText('No coding agent configured')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Integrations' })).toBeTruthy()
  })

  it('creates and selects a session and changes model/mode from session capabilities', async () => {
    runtime.createAcpSession.mockResolvedValue(session)
    runtime.setAcpSessionConfig.mockImplementation(async (request: { model?: string; mode?: string }) => ({
      ...session,
      model: request.model ?? session.model,
      mode: request.mode ?? session.mode,
    }))
    render(<AcpPanel />)

    const cwd = await screen.findByLabelText('Working folder (cwd)')
    fireEvent.change(cwd, { target: { value: '/tmp/project' } })
    fireEvent.click(screen.getByTestId('acp-create-session'))

    await waitFor(() =>
      expect(runtime.createAcpSession).toHaveBeenCalledWith(
        expect.objectContaining({ cwd: '/tmp/project', agentId: 'claude', model: 'sonnet', mode: 'code' }),
      ),
    )
    const sessionItem = await screen.findByTestId('acp-session-s1')
    expect(within(sessionItem).getByText('Ready')).toBeTruthy()

    await pickOption('Model', 'Opus')
    await waitFor(() =>
      expect(runtime.setAcpSessionConfig).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: 's1', model: 'opus' }),
      ),
    )

    await pickOption('Mode', 'Plan')
    await waitFor(() =>
      expect(runtime.setAcpSessionConfig).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: 's1', mode: 'plan' }),
      ),
    )

    await pickOption('Preset', 'Opus preset')
    await waitFor(() =>
      expect(runtime.setAcpSessionConfig).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: 's1', model: 'opus', mode: 'plan' }),
      ),
    )
  })

  it('streams thoughts, tool cards, plans and messages and cancels a running session', async () => {
    let onUpdate: ((payload: unknown) => void) | undefined
    runtime.onAcpSessionUpdate.mockImplementation((callback: (payload: unknown) => void) => {
      onUpdate = callback
      return vi.fn()
    })
    runtime.listAcpSessions.mockResolvedValue({ sessions: [session] })
    runtime.promptAcpSession.mockResolvedValue({
      sessionId: 's1',
      acpSessionId: 'acp-1',
      agentId: 'claude',
      agentName: 'Claude Code',
      stopReason: 'end_turn',
      text: 'Hello world',
      cancelled: false,
      durationMs: 12,
    })
    runtime.cancelAcpSession.mockResolvedValue({ ...session, status: 'cancelling' })
    render(<AcpPanel />)

    const sessionItem = await screen.findByTestId('acp-session-s1')
    fireEvent.click(within(sessionItem).getAllByRole('button')[0] as HTMLElement)
    expect(await screen.findByTestId('acp-timeline')).toBeTruthy()

    const composer = screen.getByLabelText('Prompt')
    fireEvent.change(composer, { target: { value: 'Fix the bug' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(runtime.promptAcpSession).toHaveBeenCalledWith({ sessionId: 's1', text: 'Fix the bug' }))
    expect(await screen.findByTestId('acp-user-entry')).toBeTruthy()

    act(() => {
      onUpdate?.({ kind: 'status', status: 'running', sessionId: 's1', timestamp: 1 })
      onUpdate?.({
        kind: 'agent_thought_chunk',
        text: 'checking files',
        sessionId: 's1',
        timestamp: 2,
      })
      onUpdate?.({
        kind: 'tool_call',
        sessionId: 's1',
        timestamp: 3,
        update: {
          toolCallId: 'tc1',
          title: 'Read file',
          kind: 'read',
          status: 'pending',
          rawInput: { path: 'a.ts' },
        },
      })
      onUpdate?.({
        kind: 'tool_call_update',
        sessionId: 's1',
        timestamp: 4,
        update: { toolCallId: 'tc1', status: 'completed', content: [{ type: 'text', text: 'file content' }] },
      })
      onUpdate?.({
        kind: 'plan',
        sessionId: 's1',
        timestamp: 5,
        update: {
          entries: [
            { content: 'Step one', status: 'completed' },
            { content: 'Step two', status: 'pending' },
          ],
        },
      })
      onUpdate?.({
        kind: 'agent_message_chunk',
        text: 'Hello ',
        sessionId: 's1',
        timestamp: 6,
      })
      onUpdate?.({
        kind: 'agent_message_chunk',
        text: 'world',
        sessionId: 's1',
        timestamp: 7,
      })
    })

    expect(await screen.findByTestId('acp-thought-entry')).toBeTruthy()
    expect(screen.getByText('checking files')).toBeTruthy()
    expect(screen.getByTestId('acp-tool-entry').textContent).toContain('Read file')
    expect(screen.getByTestId('acp-tool-entry').textContent).toContain('file content')
    expect(screen.getByTestId('acp-plan-entry').textContent).toContain('Step one')
    expect(screen.getByTestId('acp-message-entry').textContent).toContain('Hello world')

    const cancel = await screen.findByTestId('acp-cancel-session')
    fireEvent.click(cancel)
    await waitFor(() => expect(runtime.cancelAcpSession).toHaveBeenCalledWith('s1'))
  })

  // The backend auto-answers a pending permission as cancelled when its session is cancelled; the
  // dialog stayed open and its buttons answered a request that no longer existed.
  it('drops the pending permission of a session that is cancelled', async () => {
    runtime.listAcpSessions.mockResolvedValue({ sessions: [{ ...session, status: 'running' }] })
    runtime.cancelAcpSession.mockResolvedValue({ ...session, status: 'cancelling' })
    render(<AcpPanel />)
    const sessionItem = await screen.findByTestId('acp-session-s1')
    fireEvent.click(within(sessionItem).getAllByRole('button')[0] as HTMLElement)
    act(() => {
      useAcpStore.getState().enqueuePermission({
        requestId: 'p1',
        sessionId: 's1',
        title: 'Write file',
        options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
        createdAt: 1,
      })
    })
    expect(useAcpStore.getState().pendingPermissions).toHaveLength(1)
    fireEvent.click(await screen.findByTestId('acp-cancel-session'))
    await waitFor(() => expect(runtime.cancelAcpSession).toHaveBeenCalledWith('s1'))
    await waitFor(() => expect(useAcpStore.getState().pendingPermissions).toHaveLength(0))
  })
})
