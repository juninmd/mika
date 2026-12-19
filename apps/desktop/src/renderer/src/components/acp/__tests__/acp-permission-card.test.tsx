// @vitest-environment jsdom
import type { AcpPermissionRequestPayload } from '@mika/sdk/contracts'
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const resolveAcpPermission = vi.fn()

vi.mock('../../../lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { resolveAcpPermission } }),
}))

const { useAcpStore } = await import('../../../store/useAcpStore')
const { AcpPermissionCard } = await import('../AcpPermissionCard')
const { AcpPermissionGate } = await import('../AcpPermissionDialog')

const request: AcpPermissionRequestPayload = {
  requestId: 'req-1',
  sessionId: 's1',
  acpSessionId: 'acp-1',
  agentId: 'claude',
  agentName: 'Claude Code',
  title: 'Run command',
  kind: 'execute',
  arguments: { cmd: 'ls -la' },
  diff: [{ type: 'diff', path: 'a.ts', oldText: 'old', newText: 'new' }],
  toolCall: {},
  options: [
    { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
    { optionId: 'allow_always', name: 'Allow always', kind: 'allow_always' },
    { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
    { optionId: 'reject_always', name: 'Reject always', kind: 'reject_always' },
  ],
  createdAt: 1,
}

describe('ACP permission approval', () => {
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
    resolveAcpPermission.mockResolvedValue({ resolved: true })
  })
  afterEach(() => cleanup())

  it('renders agent context, raw arguments, diff preview and every harness option with its tone', () => {
    const onResolve = vi.fn()
    render(<AcpPermissionCard request={request} onResolve={onResolve} />)

    expect(screen.getByText('Permission required')).toBeTruthy()
    expect(screen.getByText('Run command')).toBeTruthy()
    expect(screen.getByText('Claude Code')).toBeTruthy()
    expect(screen.getByText('acp-1')).toBeTruthy()
    expect(screen.getByTestId('acp-permission-arguments').textContent).toContain('ls -la')
    expect(screen.getByText('a.ts')).toBeTruthy()
    expect(screen.getByText('- old')).toBeTruthy()
    expect(screen.getByText('+ new')).toBeTruthy()

    const options = screen.getAllByTestId('acp-permission-option')
    expect(options).toHaveLength(4)
    expect(options.map((node) => node.getAttribute('data-option-id'))).toEqual([
      'allow_once',
      'allow_always',
      'reject_once',
      'reject_always',
    ])
    expect(options.map((node) => node.getAttribute('data-tone'))).toEqual(['primary', 'secondary', 'danger', 'danger'])

    fireEvent.click(options[0] as HTMLElement)
    expect(onResolve).toHaveBeenCalledWith('allow_once')
  })

  it('dispatches the resolve command from the embedded gate and supports cancel', async () => {
    useAcpStore.getState().enqueuePermission(request)
    render(<AcpPermissionGate variant="embedded" sessionId="s1" />)

    fireEvent.click(screen.getByRole('button', { name: /Allow always/ }))
    await waitFor(() =>
      expect(resolveAcpPermission).toHaveBeenCalledWith({ requestId: 'req-1', optionId: 'allow_always' }),
    )
    await waitFor(() => expect(useAcpStore.getState().pendingPermissions).toHaveLength(0))

    useAcpStore.getState().enqueuePermission({ ...request, requestId: 'req-2' })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(resolveAcpPermission).toHaveBeenCalledWith({ requestId: 'req-2', cancelled: true }))
  })
})
