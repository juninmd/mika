// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TOOL_APPROVAL_COUNTDOWN_SECONDS } from '../../../../shared/tool-approval-constants'
import { useToolApprovalGate } from '../useToolApprovalGate'

type Request = { toolCallId: string; toolName: string; args: Record<string, unknown> }
const runtime = vi.hoisted(() => ({ ask: (_: unknown) => {}, answered: [] as string[] }))

vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => ({
    runtime: {
      onToolApprovalRequest: (listener: (request: unknown) => void) => {
        runtime.ask = listener
        return () => {}
      },
      sendToolApprovalResponse: (id: string) => runtime.answered.push(id),
    },
  }),
}))

const request = (toolCallId: string): Request => ({ toolCallId, toolName: 'desktop', args: {} })
const seconds = (n: number) => vi.advanceTimersByTime(n * 1000)

beforeEach(() => {
  vi.useFakeTimers()
  runtime.answered.length = 0
})
afterEach(() => vi.useRealTimers())

// The backend counts from the request. A second request waiting behind the first dialog used to get a
// fresh countdown, and its "Allow" released nothing.
it('gives a queued request only the time it still has', () => {
  const { result } = renderHook(() => useToolApprovalGate())
  act(() => {
    runtime.ask(request('first'))
    runtime.ask(request('second'))
  })
  act(() => seconds(40))
  act(() => result.current.approve())

  expect(result.current.pending?.toolCallId).toBe('second')
  expect((result.current.pending?.expiresAt ?? 0) - Date.now()).toBe((TOOL_APPROVAL_COUNTDOWN_SECONDS - 40) * 1000)
})

it('never shows a request the backend already denied', () => {
  const { result } = renderHook(() => useToolApprovalGate())
  act(() => {
    runtime.ask(request('first'))
    runtime.ask(request('second'))
  })
  act(() => seconds(TOOL_APPROVAL_COUNTDOWN_SECONDS))
  act(() => result.current.deny())

  expect(result.current.pending).toBeNull()
  expect(runtime.answered).toEqual(['first'])
})
