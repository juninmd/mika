// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useChatComposerKeyboard } from '../useChatComposerKeyboard'

function Composer(props: { listening: boolean; stopListening: () => void; onClose: () => void }) {
  const isComposingRef = useRef(false)
  const { handleKeyDown } = useChatComposerKeyboard({ isComposingRef, canSend: false, ...props })
  return <textarea aria-label="composer" onKeyDown={handleKeyDown} />
}

// The window-level Escape handler (useGlobalShortcuts) hides the composer and turns the mic off.
describe('composer Escape while dictating', () => {
  afterEach(cleanup)

  it('stops dictation without reaching the window handler that closes the composer', () => {
    const windowEscape = vi.fn()
    window.addEventListener('keydown', windowEscape)
    const stopListening = vi.fn()
    const onClose = vi.fn()
    render(<Composer listening stopListening={stopListening} onClose={onClose} />)
    fireEvent.keyDown(screen.getByLabelText('composer'), { key: 'Escape', code: 'Escape' })
    window.removeEventListener('keydown', windowEscape)
    expect(stopListening).toHaveBeenCalledOnce()
    expect(onClose).not.toHaveBeenCalled()
    expect(windowEscape).not.toHaveBeenCalled()
  })

  it('closes the composer when not dictating', () => {
    const onClose = vi.fn()
    render(<Composer listening={false} stopListening={vi.fn()} onClose={onClose} />)
    fireEvent.keyDown(screen.getByLabelText('composer'), { key: 'Escape', code: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
