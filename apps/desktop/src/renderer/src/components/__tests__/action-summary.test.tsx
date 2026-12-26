// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useActionSummaryBridge } from '../../hooks/useActionSummary'
import { ActionSummary } from '../ActionSummary'

type Payload = { requestId: string; summary: string | null }
const runtime = vi.hoisted(() => ({ send: (_: Payload) => {} }))

vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => ({
    runtime: {
      onActionSummary: (listener: (payload: Payload) => void) => {
        runtime.send = listener
        return () => {}
      },
    },
  }),
}))

afterEach(cleanup)

function Window({ showing }: { showing: string | null }) {
  useActionSummaryBridge()
  return showing && <ActionSummary requestId={showing} />
}

// A second request waits behind the first dialog: its summary lands before its own dialog exists.
it('shows a summary that arrived while the request was still queued, never another request’s', () => {
  const { rerender } = render(<Window showing="first" />)
  act(() => runtime.send({ requestId: 'second', summary: 'Apaga a pasta Fotos.' }))
  expect(screen.queryByText('Apaga a pasta Fotos.')).toBeNull()
  expect(screen.getByTestId('action-summary').getAttribute('aria-busy')).toBe('true')

  rerender(<Window showing="second" />)
  expect(screen.getByText('Apaga a pasta Fotos.')).toBeTruthy()
})

it('says so when the model could not explain the action, instead of waiting forever', () => {
  render(<Window showing="broken" />)
  act(() => runtime.send({ requestId: 'broken', summary: null }))
  expect(screen.getByText(/Não consegui resumir/)).toBeTruthy()
  expect(screen.getByTestId('action-summary').getAttribute('aria-busy')).toBe('false')
})
