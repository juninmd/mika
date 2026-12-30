import type { ChatAttachment, VTuberExpression } from '@mika/sdk/contracts'
import { useCallback } from 'react'
import type { AppAttachmentPreview, MessageSource } from '../components/app/app-shell.types'
import type { getElectronApi } from '../lib/shell-api'
import { toStage } from '../lib/stage'

type ElectronApi = ReturnType<typeof getElectronApi>

type Params = {
  eAPI: ElectronApi
  input: string
  setInput: (v: string) => void
  showInput: boolean
  closeOverlays: () => void
  stopSpeaking: () => Promise<void>
  sendMessage: (
    text: string,
    source?: MessageSource,
    attachments?: ChatAttachment[],
    previews?: AppAttachmentPreview[],
  ) => Promise<void>
  setPinned: (v: boolean) => void
  setMicEnabled: (updater: boolean | ((prev: boolean) => boolean)) => void
  setExpression: (expr: VTuberExpression, intensity?: number) => void
  spawnReaction: (x: number, y: number) => void
  scheduleExpressionReset: (fn: () => void, ms: number) => void
  mousePosRef: { current: { x: number; y: number } | undefined }
}

/** Small UI-triggered callbacks: sending the composer, pin toggle, avatar interaction, mouse tracking, overlay close. */
export function useShellUiActions({
  eAPI,
  input,
  setInput,
  showInput,
  closeOverlays,
  stopSpeaking,
  sendMessage,
  setPinned,
  setMicEnabled,
  setExpression,
  spawnReaction,
  scheduleExpressionReset,
  mousePosRef,
}: Params) {
  const closeOverlaysWrapper = useCallback(() => {
    setMicEnabled((prev) => (prev && showInput ? false : prev))
    closeOverlays()
  }, [closeOverlays, showInput, setMicEnabled])

  const handleSendText = useCallback(
    async (text: string, attachments: ChatAttachment[] = [], previews: AppAttachmentPreview[] = []) => {
      const msg = text.trim()
      if (!msg && attachments.length === 0) return
      setInput('')
      closeOverlays()
      await stopSpeaking()
      await sendMessage(msg, 'text', attachments, previews)
    },
    [setInput, closeOverlays, stopSpeaking, sendMessage],
  )

  const handleSend = useCallback(
    async (attachments: ChatAttachment[] = [], previews: AppAttachmentPreview[] = []) => {
      if (!input.trim() && attachments.length === 0) return
      await handleSendText(input, attachments, previews)
    },
    [input, handleSendText],
  )

  const handleTogglePin = useCallback(async () => {
    const next = await eAPI.shell.window?.toggleAlwaysOnTop()
    if (next !== undefined) setPinned(next)
  }, [eAPI.shell.window, setPinned])

  const handleAvatarInteract = useCallback(
    (x?: number, y?: number) => {
      setExpression('excited')
      if (x !== undefined && y !== undefined) {
        const at = toStage(x, y)
        spawnReaction(at.x, at.y)
      }
      scheduleExpressionReset(() => setExpression('neutral'), 2000)
    },
    [spawnReaction, setExpression, scheduleExpressionReset],
  )

  const handleMouseTrack = useCallback(
    (nx: number, ny: number) => {
      // Both avatars expect -1..1; converting to 0..1 stuck the gaze in the lower-right quadrant.
      mousePosRef.current = { x: nx, y: ny }
    },
    [mousePosRef],
  )

  return { closeOverlaysWrapper, handleSend, handleSendText, handleTogglePin, handleAvatarInteract, handleMouseTrack }
}
