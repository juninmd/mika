// @vitest-environment jsdom
import type { IntegrationsView } from '@mika/sdk/contracts'
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const probeAcpAgent = vi.fn()
vi.mock('../../../src/lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { probeAcpAgent } }),
}))

const { AgentsSection } = await import('../agents-section')

const view: IntegrationsView = {
  api: { enabled: false, port: 47615, tokenSet: false },
  webhooks: [],
  telegram: { enabled: false, tokenSet: false, allowed: [], approvals: false },
  discord: { enabled: false, tokenSet: false, allowed: [], approvals: false },
  acpAgents: [
    {
      id: 'claude',
      name: 'Claude Code',
      command: 'claude-code-acp',
      args: ['--stdio'],
      defaultModel: 'sonnet',
      defaultMode: 'code',
      defaultPreset: null,
      timeoutSeconds: 180,
      envAllowlist: ['ANTHROPIC_API_KEY'],
      env: {},
      envKeys: ['ANTHROPIC_API_KEY'],
      presets: [
        {
          id: 'opus',
          name: 'Opus',
          label: 'Opus preset',
          model: 'opus',
          mode: 'plan',
          args: ['--model', 'opus'],
          env: {},
          envKeys: ['PRESET_SECRET'],
        },
      ],
    },
  ],
  acpDefaultAgent: 'claude',
  acpProjects: [],
}

describe('Integrations AgentsSection', () => {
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
    probeAcpAgent.mockResolvedValue({
      ok: true,
      name: 'Mock ACP',
      version: '1.2.3',
      protocolVersion: 1,
      loadSession: true,
      resumeSession: false,
      capabilities: { loadSession: true },
      availableModels: [{ id: 'sonnet', name: 'Sonnet' }],
      availableModes: [{ id: 'code', name: 'Code' }],
      configOptions: [{ id: 'model', name: 'Model', options: [] }],
      latencyMs: 42,
    })
  })
  afterEach(() => cleanup())

  it('edits defaults, env allowlist, extra env vars and presets respecting redaction', async () => {
    const run = vi.fn().mockResolvedValue(view)
    render(<AgentsSection view={view} run={run} busy={false} />)
    const card = screen.getByTestId('agent-card-claude')
    fireEvent.click(within(card).getByRole('button', { name: 'Customize' }))

    fireEvent.change(within(card).getByLabelText('Default model'), { target: { value: 'opus' } })
    fireEvent.change(within(card).getByLabelText('Default mode'), { target: { value: 'plan' } })
    fireEvent.change(within(card).getByLabelText('Timeout (seconds)'), { target: { value: '240' } })
    fireEvent.change(within(card).getByLabelText('Inherited env allowlist'), {
      target: { value: 'ANTHROPIC_API_KEY, CUSTOM_VAR' },
    })

    const secretPlaceholders = within(card).getAllByPlaceholderText('Saved secret; leave empty to keep')
    expect(secretPlaceholders.every((input) => (input as HTMLInputElement).value === '')).toBe(true)
    fireEvent.click(within(card).getAllByRole('button', { name: 'Add variable' })[0] as HTMLElement)
    fireEvent.change(within(card).getByLabelText('Variable 2'), { target: { value: 'CUSTOM_VAR' } })
    fireEvent.change(within(card).getByLabelText('Value 2'), { target: { value: 'enabled' } })

    fireEvent.click(within(card).getByRole('button', { name: 'Add preset' }))
    const preset = within(card).getByTestId('agent-preset-1')
    fireEvent.change(within(preset).getByLabelText('Preset id'), { target: { value: 'fast' } })
    fireEvent.change(within(preset).getByLabelText('Name'), { target: { value: 'Fast' } })
    fireEvent.change(within(preset).getByLabelText('Label'), { target: { value: 'Fast preset' } })
    fireEvent.change(within(preset).getByLabelText('Extra args'), { target: { value: '--model haiku' } })
    fireEvent.change(within(preset).getByLabelText('Model hint'), { target: { value: 'haiku' } })
    fireEvent.change(within(preset).getByLabelText('Mode hint'), { target: { value: 'code' } })

    fireEvent.click(within(card).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(run).toHaveBeenCalled())

    const request = run.mock.calls[0]?.[0] as {
      action: string
      agents: Array<Record<string, unknown>>
    }
    expect(request.action).toBe('save-agents')
    const saved = request.agents[0] as {
      defaultModel: string
      defaultMode: string
      timeoutSeconds: number
      envAllowlist: string[]
      env: Record<string, string>
      presets: Array<Record<string, unknown>>
    }
    expect(saved.defaultModel).toBe('opus')
    expect(saved.defaultMode).toBe('plan')
    expect(saved.timeoutSeconds).toBe(240)
    expect(saved.envAllowlist).toEqual(['ANTHROPIC_API_KEY', 'CUSTOM_VAR'])
    expect(saved.env).toEqual({ CUSTOM_VAR: 'enabled' })
    expect(saved.presets).toHaveLength(2)
    expect(saved.presets[1]).toMatchObject({
      id: 'fast',
      name: 'Fast',
      label: 'Fast preset',
      model: 'haiku',
      mode: 'code',
      args: ['--model', 'haiku'],
    })
  })

  it('runs the ACP probe on Testar and shows identity, capabilities, models, modes, config options and latency', async () => {
    const run = vi.fn().mockResolvedValue(view)
    render(<AgentsSection view={view} run={run} busy={false} />)
    const card = screen.getByTestId('agent-card-claude')

    fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
    await waitFor(() => expect(probeAcpAgent).toHaveBeenCalledWith({ agentId: 'claude' }))

    const result = await screen.findByTestId('agent-probe-result')
    expect(result.textContent).toContain('Mock ACP')
    expect(result.textContent).toContain('v1.2.3')
    expect(result.textContent).toContain('42 ms')
    expect(result.textContent).toContain('Sonnet')
    expect(result.textContent).toContain('Code')
    expect(result.textContent).toContain('Model')
    expect(within(result).getAllByLabelText('Yes').length).toBeGreaterThan(0)
    expect(within(result).getAllByLabelText('No').length).toBeGreaterThan(0)
  })

  it('shows the probe error message when the agent fails', async () => {
    probeAcpAgent.mockRejectedValue(new Error('command not found'))
    render(<AgentsSection view={view} run={vi.fn().mockResolvedValue(view)} busy={false} />)
    const card = screen.getByTestId('agent-card-claude')
    fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'command not found')
  })

  it('tests what is on screen and then offers the models the agent announced', async () => {
    probeAcpAgent.mockResolvedValue({
      ok: true,
      availableModels: [],
      configOptions: [{ id: 'model', category: 'model', options: [{ value: 'haiku', name: 'Haiku' }] }],
    })
    const run = vi.fn().mockResolvedValue(view)
    render(<AgentsSection view={view} run={run} busy={false} />)
    const card = screen.getByTestId('agent-card-claude')
    fireEvent.click(within(card).getByRole('button', { name: 'Customize' }))
    fireEvent.change(within(card).getByLabelText('Extra arguments'), { target: { value: '--acp' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
    await waitFor(() => expect(probeAcpAgent.mock.calls[0]?.[0].agent).toMatchObject({ id: 'claude', args: ['--acp'] }))

    fireEvent.click(await within(card).findByRole('button', { name: /Default model/ }))
    fireEvent.click(await screen.findByRole('option', { name: 'Haiku' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(run.mock.calls[0]?.[0].agents[0]).toMatchObject({ defaultModel: 'haiku' }))
  })

  it('offers a detected agent that is not in the list, unless it cannot run yet', async () => {
    const run = vi.fn().mockResolvedValue(view)
    const gemini = {
      id: 'gemini',
      name: 'Gemini CLI',
      path: '/usr/bin/gemini',
      command: 'gemini',
      args: ['--acp'],
      via: 'native' as const,
      agentId: null,
      envAllowlist: [],
    }
    const codex = { ...gemini, id: 'codex', name: 'Codex', via: 'missing-node' as const }
    render(<AgentsSection view={{ ...view, acpDetected: [gemini, codex] }} run={run} busy={false} />)
    const detection = screen.getByTestId('agents-detection')
    expect(within(detection).getByRole('status').textContent).toContain('Gemini CLI, Codex')
    expect(within(detection).getByText(/Install Node\.js/)).toBeTruthy()
    fireEvent.click(within(detection).getByRole('button', { name: 'Use this agent' }))
    await waitFor(() =>
      expect(run.mock.calls[0]?.[0].agents.at(-1)).toMatchObject({ id: 'gemini', command: 'gemini', args: ['--acp'] }),
    )
  })
})
