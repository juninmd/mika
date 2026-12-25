import type { GlobalShortcutsRequest, ShortcutRefusal } from '@mika/sdk/contracts'
import type { TranslationDict } from '@mika/sdk/i18n'
import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Translate, useI18n } from '../../../hooks/useI18n'
import { commandModifiersLabel, shortcutById } from '../../../lib/app-shortcuts'
import { isMacPlatform } from '../../../lib/keyboard-shortcuts'
import { displayKey, requestShortcuts } from '../../../lib/shortcut-state'
import { useShortcutRecorder } from './shortcut-recorder'

const REFUSAL_TEXT: Record<ShortcutRefusal['reason'], keyof TranslationDict> = {
  invalid: 'settings.shortcuts.refused.invalid',
  needsModifier: 'settings.shortcuts.refused.needsModifier',
  reserved: 'settings.shortcuts.refused.reserved',
  taken: 'settings.shortcuts.refused.taken',
  busy: 'settings.shortcuts.refused.busy',
}

function refusalText(t: Translate, refusal: ShortcutRefusal, accelerator: string): string {
  return t(REFUSAL_TEXT[refusal.reason], {
    key: displayKey(accelerator),
    other: refusal.by ? t(shortcutById(refusal.by).label) : '',
    modifiers: commandModifiersLabel(isMacPlatform()),
  })
}

type Problem = { id: string; text: string } | null

/** Sends a change and keeps the reason of the last refusal. Answers whether the change went through. */
function useShortcutRequest() {
  const { t } = useI18n()
  const [problem, setProblem] = useState<Problem>(null)
  const send = useCallback(
    async (id: string, request: GlobalShortcutsRequest, accelerator = '') => {
      try {
        const refusal = await requestShortcuts(request)
        setProblem(refusal ? { id, text: refusalText(t, refusal, accelerator) } : null)
        return !refusal
      } catch (error) {
        setProblem({ id, text: toDisplayError(error, t('settings.shortcuts.saveFailed')) })
        return false
      }
    },
    [t],
  )
  return { problem, send }
}

/** What the "Atalhos" tab does. One row records at a time. */
export function useShortcutEditor() {
  const { t } = useI18n()
  const { problem, send } = useShortcutRequest()
  const [recording, setRecording] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  // From the click on "Trocar" (the answer takes a moment) until the keys are back.
  const holdsKeys = useRef(false)
  const mounted = useRef(true)

  const release = () => {
    holdsKeys.current = false
    setRecording(null)
  }
  const record = async (id: string) => {
    holdsKeys.current = true
    const started = await send(id, { action: 'record' })
    if (started && mounted.current) setRecording(id)
    else if (started) requestShortcuts({ action: 'cancel' }).catch(() => {})
  }
  const cancel = () => {
    if (!recording) return
    release()
    void send(recording, { action: 'cancel' })
  }
  const save = async (accelerator: string) => {
    if (!recording) return
    release()
    const done = await send(recording, { action: 'set', id: recording, accelerator }, accelerator)
    setSaved(done ? `${t(shortcutById(recording).label)}: ${displayKey(accelerator)}` : '')
  }
  useShortcutRecorder(recording !== null, (accelerator) => void save(accelerator), cancel)

  // Leaving the tab mid-recording: the keys come back at once instead of at the backend's time limit.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (holdsKeys.current) requestShortcuts({ action: 'cancel' }).catch(() => {})
    }
  }, [])

  const toggle = (id: string, accelerator: string, enabled: boolean) => {
    release()
    return send(id, { action: 'enable', id, enabled }, accelerator)
  }
  return { recording, problem, saved, record, cancel, toggle, reset: () => send('', { action: 'reset' }) }
}
