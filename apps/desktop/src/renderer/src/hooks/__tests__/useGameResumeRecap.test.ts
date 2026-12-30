// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGameResumeRecap } from '../useGameResumeRecap'

type Handler = (payload: { game?: string; previousSessionSummary?: string | null }) => void
let onChanged: Handler = () => {}
let onStopped: () => void = () => {}

vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => ({
    runtime: {
      onGameChanged: (handler: Handler) => {
        onChanged = handler
        return () => {}
      },
      onGameStopped: (handler: () => void) => {
        onStopped = handler
        return () => {}
      },
    },
  }),
}))

describe('useGameResumeRecap', () => {
  beforeEach(() => {
    onChanged = () => {}
    onStopped = () => {}
  })

  it('shows the recap only when the game changed event carries a previous session summary', () => {
    const { result } = renderHook(() => useGameResumeRecap())
    act(() =>
      onChanged({
        game: 'Hollow Knight',
        previousSessionSummary: '- Last session: Derrotou o Hornet.\n- Latest places: Dirtmouth',
      }),
    )
    expect(result.current.recap).toEqual({
      game: 'Hollow Knight',
      summary: 'Derrotou o Hornet.',
      places: ['Dirtmouth'],
    })

    act(() => onChanged({ game: 'Dota 2', previousSessionSummary: null }))
    expect(result.current.recap).toBeNull()

    act(() => onChanged({ game: 'Hollow Knight', previousSessionSummary: '- Last session: Derrotou o Hornet.' }))
    act(() => onStopped())
    expect(result.current.recap).toBeNull()
  })

  it('dismisses the card without waiting for another event', () => {
    const { result } = renderHook(() => useGameResumeRecap())
    act(() => onChanged({ game: 'Hollow Knight', previousSessionSummary: '- Last session: Derrotou o Hornet.' }))
    act(() => result.current.dismiss())
    expect(result.current.recap).toBeNull()
  })
})
