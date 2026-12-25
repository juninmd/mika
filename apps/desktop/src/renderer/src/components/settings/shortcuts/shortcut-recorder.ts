import { useCallback, useEffect, useRef } from 'react'
import { acceleratorFromEvent } from '../../../lib/app-shortcuts'
import { isMacPlatform } from '../../../lib/keyboard-shortcuts'

/** Shorter than the backend's own limit (`registry.rs`), so the row never waits for a key nobody hears. */
const RECORDING_MS = 15_000

/** Bare Tab, Enter and Space keep working on the focused "Cancelar" button: none could be a global key. */
function isNavigation(event: KeyboardEvent): boolean {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return false
  return ['Tab', 'Enter', 'Space'].includes(event.code)
}

/**
 * While `active`, the next combination goes to `onKey` and to nobody else; Esc, leaving the window or
 * waiting too long calls `onCancel`. It is delivered when a key goes UP: registered while still held,
 * the new shortcut would fire on the auto-repeat of the very press that chose it.
 */
export function useShortcutRecorder(active: boolean, onKey: (accelerator: string) => void, onCancel: () => void) {
  const handlers = useRef({ onKey, onCancel })
  handlers.current = { onKey, onCancel }
  const cancel = useCallback(() => handlers.current.onCancel(), [])

  useEffect(() => {
    if (!active) return
    let chosen: string | null = null
    const onKeyDown = (event: KeyboardEvent) => {
      if (isNavigation(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.code === 'Escape') return cancel()
      chosen = acceleratorFromEvent(event, isMacPlatform()) ?? chosen
    }
    const onKeyUp = () => {
      if (chosen) handlers.current.onKey(chosen)
    }
    const timer = setTimeout(cancel, RECORDING_MS)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', cancel)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', cancel)
    }
  }, [active, cancel])
}
