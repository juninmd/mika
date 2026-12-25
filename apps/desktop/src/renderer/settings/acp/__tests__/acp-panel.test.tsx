// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const runtime = {
  integrations: vi.fn(),
  probeAcpAgent: vi.fn(),
  pickAcpFolder: vi.fn(),
  pickAcpFiles: vi.fn(),
  listAcpSessions: vi.fn(),
  getAcpSessionHistory: vi.fn(),
  renameAcpSession: vi.fn(),
  deleteAcpSession: vi.fn(),
  createAcpSession: vi.fn(),
  resumeAcpSession: vi.fn(),
  promptAcpSession: vi.fn(),
  setAcpSessionConfig: vi.fn(),
  cancelAcpSession: vi.fn(),
  closeAcpSession: vi.fn(),
  resolveAcpPermission: vi.fn(),
  onAcpFilesDragged: vi.fn<(callback: (payload: unknown) => void) => () => void>(),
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
    runtime.getAcpSessionHistory.mockResolvedValue({ events: [], lastSeq: 0 })
    runtime.onAcpFilesDragged.mockReturnValue(vi.fn())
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

  it('finds, renames and deletes a stored session', async () => {
    const other = { ...session, id: 's2', title: 'Migração do banco', cwd: '/tmp/api', status: 'closed' }
    runtime.listAcpSessions.mockResolvedValue({ sessions: [{ ...session, title: 'Fix the login' }, other] })
    runtime.renameAcpSession.mockImplementation(async (_id, title) => ({ ...other, title }))
    render(<AcpPanel />)
    await screen.findByTestId('acp-session-s1')
    const search = screen.getByRole('searchbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'migracao' } })
    expect(screen.queryByTestId('acp-session-s1')).toBeNull()

    fireEvent.click(within(screen.getByTestId('acp-session-s2')).getAllByRole('button')[0] as HTMLElement)
    const rename = (value: string, key: string) => {
      fireEvent.click(screen.getByRole('button', { name: 'Rename conversation' }))
      const field = screen.getByLabelText('Conversation name')
      fireEvent.change(field, { target: { value } })
      fireEvent.keyDown(field, { key })
    }
    rename('Dropped', 'Escape')
    rename('Postgres', 'Enter')
    expect(await screen.findByRole('heading', { name: 'Postgres' })).toBeTruthy()
    expect(runtime.renameAcpSession.mock.calls).toEqual([['s2', 'Postgres']])

    fireEvent.change(search, { target: { value: 'postgres' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Postgres' }))
    expect(runtime.deleteAcpSession).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByTestId('acp-session-s2')).toBeNull())
    expect(runtime.deleteAcpSession).toHaveBeenCalledWith('s2')
  })

  it('starts a session from the first request and changes model/mode from session capabilities', async () => {
    runtime.createAcpSession.mockResolvedValue(session)
    runtime.promptAcpSession.mockResolvedValue({})
    runtime.setAcpSessionConfig.mockImplementation(async (request: { model?: string; mode?: string }) => ({
      ...session,
      model: request.model ?? session.model,
      mode: request.mode ?? session.mode,
    }))
    render(<AcpPanel />)

    fireEvent.change(await screen.findByLabelText('Working folder (cwd)'), { target: { value: '/tmp/other' } })
    const prompt = screen.getByLabelText('Prompt')
    fireEvent.change(prompt, { target: { value: 'Fix the bug' } })
    fireEvent.keyDown(prompt, { key: 'Enter' })

    await waitFor(() =>
      expect(runtime.createAcpSession).toHaveBeenCalledWith(
        expect.objectContaining({ cwd: '/tmp/other', agentId: 'claude', model: 'sonnet', mode: 'code' }),
      ),
    )
    await waitFor(() => expect(runtime.promptAcpSession).toHaveBeenCalledWith({ sessionId: 's1', text: 'Fix the bug' }))
    const sessionItem = await screen.findByTestId('acp-session-s1')
    act(() =>
      useAcpStore
        .getState()
        .applySessionUpdate({ kind: 'user_prompt', text: 'Fix the bug', sessionId: 's1', timestamp: 1 }),
    )
    expect(within(sessionItem).getByText('Fix the bug')).toBeTruthy()

    act(() =>
      useAcpStore
        .getState()
        .applySessionUpdate({ kind: 'status', status: 'completed', sessionId: 's1', timestamp: Date.now() }),
    )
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
    act(() => onUpdate?.({ kind: 'user_prompt', text: 'Fix the bug', sessionId: 's1', timestamp: 1 }))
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

    // The agent moved on to its answer, so its steps folded to one line.
    expect((await screen.findByTestId('acp-message-entry')).textContent).toContain('Hello world')
    expect(screen.queryByTestId('acp-tool-entry')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /2 steps/ }))
    expect(screen.getByTestId('acp-thought-entry').textContent).toContain('checking files')
    expect(screen.getByTestId('acp-tool-entry').textContent).toContain('Read file')
    expect(screen.getByTestId('acp-tool-entry').textContent).toContain('file content')
    expect(screen.getByTestId('acp-plan-entry').textContent).toContain('Step one')

    const cancel = await screen.findByTestId('acp-cancel-session')
    fireEvent.click(cancel)
    await waitFor(() => expect(runtime.cancelAcpSession).toHaveBeenCalledWith('s1'))
  })

  it('sends pasted images with the request and says which ones it left out', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 960, height: 480, close: vi.fn() }))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,cHJldmlldw==')
    const seeing = { ...session, capabilities: { promptCapabilities: { image: true } } }
    runtime.listAcpSessions.mockResolvedValue({ sessions: [seeing] })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const files = [
      new File(['png'], 'a.png', { type: 'image/png' }),
      new File(['x'], 'a.svg', { type: 'image/svg+xml' }),
    ]
    fireEvent.paste(screen.getByLabelText('Prompt'), { clipboardData: { files } })
    expect(await screen.findByRole('img', { name: 'Image 1' })).toBeTruthy()
    expect(screen.getByText(/Images not attached: 1/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'What is wrong here?' } })
    fireEvent.keyDown(screen.getByLabelText('Prompt'), { key: 'Enter' })
    const images = [{ mimeType: 'image/png', data: btoa('png'), preview: 'data:image/jpeg;base64,cHJldmlldw==' }]
    await waitFor(() =>
      expect(runtime.promptAcpSession).toHaveBeenCalledWith({ sessionId: 's1', text: 'What is wrong here?', images }),
    )
    expect(screen.queryByRole('img')).toBeNull()

    // Written while the agent works: the image waits in the queue, survives an edit and leaves with its text.
    fireEvent.paste(screen.getByLabelText('Prompt'), { clipboardData: { files: files.slice(0, 1) } })
    await screen.findByRole('img', { name: 'Image 1' })
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'And here?' } })
    fireEvent.keyDown(screen.getByLabelText('Prompt'), { key: 'Enter' })
    expect(screen.getByRole('img', { name: 'Attachments: 1' })).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'Image 1' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued request' }))
    expect(screen.getByRole('img', { name: 'Image 1' })).toBeTruthy()
    fireEvent.keyDown(screen.getByLabelText('Prompt'), { key: 'Enter' })
    act(() =>
      useAcpStore.getState().applySessionUpdate({ kind: 'status', status: 'completed', sessionId: 's1', timestamp: 2 }),
    )
    expect(runtime.promptAcpSession.mock.calls[1]).toEqual([{ sessionId: 's1', text: 'And here?', images }])
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('attaches picked and dropped files, and an image goes as a file to an agent that cannot see', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close: vi.fn() }))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,cHJldmlldw==')
    const notes = { path: '/tmp/notes.pdf', name: 'notes.pdf' }
    const photo = { path: '/tmp/a.png', name: 'a.png', image: { mimeType: 'image/png', data: btoa('png') } }
    const drag = (payload: unknown) => act(() => runtime.onAcpFilesDragged.mock.lastCall?.[0](payload))
    // The start screen does not know yet whether the agent reads images, so the thumbnail shows up.
    runtime.pickAcpFiles.mockResolvedValue([notes, photo])
    runtime.createAcpSession.mockResolvedValue({ ...session, id: 's9' })
    render(<AcpPanel />)
    await screen.findByLabelText('Working folder (cwd)')
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    expect(await screen.findByRole('img', { name: 'Image 1' })).toBeTruthy()
    expect(runtime.pickAcpFiles).toHaveBeenCalledWith({ startIn: '/tmp/project' })

    drag({ phase: 'over', files: [] })
    expect(screen.getByText('Drop to attach to the request')).toBeTruthy()
    drag({ phase: 'drop', files: [notes, { path: '/tmp/log.txt', name: 'log.txt' }] })
    expect(screen.queryByText('Drop to attach to the request')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove log.txt' }))
    expect(screen.getAllByText('notes.pdf')).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Summarize' } })
    fireEvent.keyDown(screen.getByLabelText('Prompt'), { key: 'Enter' })
    await waitFor(() =>
      expect(runtime.promptAcpSession).toHaveBeenCalledWith({
        sessionId: 's9',
        text: 'Summarize',
        files: ['/tmp/notes.pdf', '/tmp/a.png'],
      }),
    )
    // Pasted content has no path to fall back to, so this agent cannot get it.
    const pasted = [new File(['png'], 'b.png', { type: 'image/png' })]
    fireEvent.paste(screen.getByLabelText('Prompt'), { clipboardData: { files: pasted } })
    expect(await screen.findByText(/cannot receive what was pasted/)).toBeTruthy()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('gives the request back when the session cannot be created', async () => {
    runtime.createAcpSession.mockRejectedValue(new Error('agent not found'))
    render(<AcpPanel />)
    await screen.findByLabelText('Working folder (cwd)')
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Fix the bug' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText(/agent not found/)).toBeTruthy()
    expect((screen.getByLabelText('Prompt') as HTMLTextAreaElement).value).toBe('Fix the bug')
    expect(runtime.promptAcpSession).not.toHaveBeenCalled()
  })

  it('fills the working folder from the OS dialog and keeps it when the dialog is cancelled', async () => {
    runtime.pickAcpFolder.mockResolvedValueOnce('/tmp/picked').mockResolvedValueOnce(null)
    render(<AcpPanel />)
    const field = (await screen.findByLabelText('Working folder (cwd)')) as HTMLInputElement
    const choose = screen.getByRole('button', { name: 'Choose folder' })

    fireEvent.click(choose)
    await waitFor(() => expect(field.value).toBe('/tmp/picked'))
    expect(runtime.pickAcpFolder).toHaveBeenLastCalledWith({ startIn: '/tmp/project' })

    await waitFor(() => expect(choose).toHaveProperty('disabled', false))
    fireEvent.click(choose)
    await waitFor(() => expect(runtime.pickAcpFolder).toHaveBeenLastCalledWith({ startIn: '/tmp/picked' }))
    await waitFor(() => expect(choose).toHaveProperty('disabled', false))
    expect(field.value).toBe('/tmp/picked')
  })

  // Confirming a Japanese/Chinese candidate with Enter sent the half-typed text; WebKit only marks it with 229.
  it.each([
    ['isComposing', { isComposing: true }],
    ['keyCode 229', { keyCode: 229 }],
  ])('does not send on the Enter that confirms an IME candidate (%s)', async (_, init) => {
    render(<AcpPanel />)
    await screen.findByLabelText('Working folder (cwd)')
    const prompt = screen.getByLabelText('Prompt')
    fireEvent.change(prompt, { target: { value: 'なおして' } })
    fireEvent.keyDown(prompt, { key: 'Enter', ...init })
    await act(async () => {})
    expect(runtime.createAcpSession).not.toHaveBeenCalled()
  })

  it('stops and then resumes a task delegated by Mika', async () => {
    const task = { ...session, id: 'delegate-1', status: 'running', background: true }
    runtime.listAcpSessions.mockResolvedValue({ sessions: [task] })
    runtime.cancelAcpSession.mockResolvedValue(undefined)
    runtime.resumeAcpSession.mockResolvedValue({ ...task, status: 'ready', background: false })
    render(<AcpPanel />)
    fireEvent.click(
      within(await screen.findByTestId('acp-session-delegate-1')).getAllByRole('button')[0] as HTMLElement,
    )
    await waitFor(() => expect(runtime.getAcpSessionHistory).toHaveBeenCalledWith('delegate-1'))
    expect(await screen.findByText(/Mika delegated this task/)).toBeTruthy()
    fireEvent.click(await screen.findByTestId('acp-cancel-session'))
    await waitFor(() => expect(runtime.cancelAcpSession).toHaveBeenCalledWith('delegate-1'))

    act(() => {
      useAcpStore
        .getState()
        .applySessionUpdate({ kind: 'status', status: 'disconnected', sessionId: 'delegate-1', timestamp: 2 })
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(runtime.resumeAcpSession).toHaveBeenCalledWith({ sessionId: 'delegate-1' }))
    expect(await screen.findByLabelText('Prompt')).toBeTruthy()

    // Resumed, it is an ordinary session: a request made while the agent works waits in the queue.
    act(() => {
      useAcpStore
        .getState()
        .applySessionUpdate({ kind: 'status', status: 'running', sessionId: 'delegate-1', timestamp: 3 })
    })
    expect(await screen.findByText(/A new request joins the queue/)).toBeTruthy()
  })

  it('completes a command the agent announced, then sends it with its arguments', async () => {
    const announce = (...availableCommands: object[]) => ({
      kind: 'available_commands_update',
      update: { sessionUpdate: 'available_commands_update', availableCommands },
      sessionId: 's1',
      timestamp: 1,
    })
    const compact = { name: 'compact', description: 'Summarize the conversation' }
    const review = { name: 'review', description: 'Review a pull request', input: { hint: '[pr]' } }
    runtime.listAcpSessions.mockResolvedValue({ sessions: [session] })
    // Announced once per session, so a reopened window only has it in the history.
    runtime.getAcpSessionHistory.mockResolvedValue({ events: [announce(compact)], lastSeq: 1 })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const box = screen.getByLabelText('Prompt')
    fireEvent.change(box, { target: { value: '/' } })
    expect(await screen.findAllByRole('option')).toHaveLength(1)

    act(() => useAcpStore.getState().applySessionUpdate(announce(compact, review)))
    expect(screen.getAllByRole('option')).toHaveLength(2)
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect((box as HTMLTextAreaElement).value).toBe('/review ')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(runtime.promptAcpSession).not.toHaveBeenCalled()

    fireEvent.change(box, { target: { value: '/review 12' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(runtime.promptAcpSession).toHaveBeenCalledWith({ sessionId: 's1', text: '/review 12' }))

    act(() =>
      useAcpStore.getState().applySessionUpdate({ kind: 'status', status: 'completed', sessionId: 's1', timestamp: 2 }),
    )
    // Nothing left to complete: Enter goes straight to the agent.
    fireEvent.change(box, { target: { value: '/compact' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(runtime.promptAcpSession).toHaveBeenCalledWith({ sessionId: 's1', text: '/compact' }))
  })

  it('offers no resume for a delegated task the agent never opened', async () => {
    render(<AcpPanel />)
    await screen.findByLabelText('Working folder (cwd)')
    act(() => {
      useAcpStore.getState().applySessionUpdate({
        kind: 'status',
        status: 'error',
        sessionId: 'delegate-1',
        acpSessionId: '',
        agentId: 'claude',
        agentName: 'Claude Code',
        timestamp: 1,
      })
    })
    const item = screen.getByTestId('acp-session-delegate-1')
    expect(within(item).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(item).getByRole('button'))
    expect(await screen.findByText(/Mika delegated this task/)).toBeTruthy()
    expect(screen.queryByLabelText('Prompt')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Close session' })).toBeNull()
  })

  it('copies the raw answer and a code block, not their rendered text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    runtime.listAcpSessions.mockResolvedValue({ sessions: [session] })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const answer = 'Use **this**:\n\n```ts\nconst a = 1\n```'
    const send = useAcpStore.getState().applySessionUpdate
    act(() => send({ kind: 'agent_message_chunk', text: answer, sessionId: 's1', timestamp: 1 }))
    expect(screen.queryByRole('button', { name: 'Copy answer' })).toBeNull()
    act(() => send({ kind: 'status', status: 'completed', sessionId: 's1', timestamp: 2 }))

    fireEvent.click(screen.getByRole('button', { name: 'Copy answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(writeText.mock.calls).toEqual([[answer], ['const a = 1']]))
    vi.unstubAllGlobals()
  })

  it('opens the changes panel from the files a finished turn edited', async () => {
    runtime.listAcpSessions.mockResolvedValue({ sessions: [session] })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    act(() => {
      useAcpStore.getState().applySessionUpdate({
        kind: 'tool_call',
        sessionId: 's1',
        timestamp: 1,
        update: {
          toolCallId: 'e1',
          title: 'Edit a.ts',
          kind: 'edit',
          status: 'completed',
          content: [{ type: 'diff', path: '/tmp/project/src/a.ts', oldText: 'old', newText: 'new' }],
        },
      })
    })
    // The history read on opening rebuilds the entries, the clicked one included.
    await waitFor(() => expect(useAcpStore.getState().historyBuffers).toEqual({}))
    fireEvent.click(await screen.findByTestId('acp-changed-files'))
    const panel = await screen.findByTestId('acp-changes-panel')
    expect(within(panel).getByText('src/a.ts')).toBeTruthy()
    expect(within(panel).getByText('- old')).toBeTruthy()
    expect(within(panel).getByText('+ new')).toBeTruthy()
  })

  it('holds requests written while the agent works and sends them one per finished turn', async () => {
    runtime.listAcpSessions.mockResolvedValue({ sessions: [{ ...session, status: 'running' }] })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const box = screen.getByLabelText('Prompt') as HTMLTextAreaElement
    for (const text of ['first', 'second', 'third']) {
      fireEvent.change(box, { target: { value: text } })
      fireEvent.keyDown(box, { key: 'Enter' })
    }
    const queue = () => within(screen.getByRole('list', { name: 'Queued requests' })).getAllByRole('listitem')
    expect(queue().map((item) => item.textContent)).toEqual(['first', 'second', 'third'])
    expect(runtime.promptAcpSession).not.toHaveBeenCalled()

    fireEvent.click(within(queue()[1] as HTMLElement).getByRole('button', { name: 'Edit queued request' }))
    expect(box.value).toBe('second')

    const status = (value: string) =>
      act(() =>
        useAcpStore.getState().applySessionUpdate({ kind: 'status', status: value, sessionId: 's1', timestamp: 1 }),
      )
    status('completed')
    expect(runtime.promptAcpSession.mock.calls).toEqual([[{ sessionId: 's1', text: 'first' }]])
    status('completed')
    expect(runtime.promptAcpSession.mock.calls[1]).toEqual([{ sessionId: 's1', text: 'third' }])
    expect(screen.queryByRole('list', { name: 'Queued requests' })).toBeNull()
  })

  it('rebuilds the conversation from the backend without losing or repeating what arrives meanwhile', async () => {
    runtime.listAcpSessions.mockResolvedValue({ sessions: [{ ...session, status: 'running' }] })
    const update = (seq: number, kind: string, text: string) => ({ kind, text, sessionId: 's1', timestamp: seq, seq })
    let answer: ((history: unknown) => void) | undefined
    runtime.getAcpSessionHistory.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const live = (payload: ReturnType<typeof update>) => act(() => useAcpStore.getState().applySessionUpdate(payload))
    live(update(3, 'agent_message_chunk', 'lo '))
    live(update(4, 'agent_message_chunk', 'world'))

    // The snapshot was taken between the two live chunks.
    const events = [update(1, 'user_prompt', 'Say hi'), update(3, 'agent_message_chunk', 'hello ')]
    await act(async () => answer?.({ events, lastSeq: 3 }))
    expect(screen.getByTestId('acp-user-entry').textContent).toContain('Say hi')
    expect(screen.getByTestId('acp-message-entry').textContent).toBe('hello world')
    live(update(5, 'agent_message_chunk', '!'))
    expect(screen.getByTestId('acp-message-entry').textContent).toBe('hello world!')
  })

  it('shows how full the context is and keeps the cost between updates that omit it', async () => {
    const usage = (update: Record<string, unknown>) => ({ kind: 'usage_update', update, sessionId: 's1', timestamp: 1 })
    const before = usage({ used: 50_000, size: 200_000, cost: { amount: 0.42, currency: 'USD' } })
    runtime.getAcpSessionHistory.mockResolvedValue({ events: [before], lastSeq: 1 })
    runtime.listAcpSessions.mockResolvedValue({ sessions: [session] })
    render(<AcpPanel />)
    fireEvent.click(within(await screen.findByTestId('acp-session-s1')).getAllByRole('button')[0] as HTMLElement)
    const meter = await screen.findByTestId('acp-usage')
    expect(meter.textContent).toContain('25%')
    const report = (update: Record<string, unknown>) =>
      act(() => useAcpStore.getState().applySessionUpdate(usage(update)))
    report({ used: 150_000, size: 200_000 })
    expect(meter.textContent).toBe('75%Context: 150K of 200K tokens · $0.42 so far')
    // An agent that does not know its window, or sends a made-up currency, must not break the screen.
    report({ used: 10, size: 0 })
    report({ used: 190_000, size: 200_000, cost: { amount: 1, currency: 'credits' } })
    expect(meter.textContent).toContain('95%')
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
