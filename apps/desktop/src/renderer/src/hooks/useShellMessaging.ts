import type { ChatAttachment, CrisisRegion, VTuberExpression } from '@mika/sdk/contracts'
import { t } from '@mika/sdk/i18n'
import { isNetworkError, toDisplayError } from '@mika/sdk-ui'
import { useCallback, useRef, useState } from 'react'
import type { AppAttachmentPreview, AppMessage, AppStatus, MessageSource } from '../components/app/app-shell.types'
import { stripActionTags } from '../lib/avatar-tags'
import { rendererLog } from '../lib/renderer-logger'
import type { ReplyPerformance } from '../lib/reply-performance'
import type { getElectronApi } from '../lib/shell-api'
import { isHeldSpeechStale } from '../lib/speech-turn'
import { useChatStore } from '../store/useChatStore'
import { useEffectsStore } from '../store/useEffectsStore'
import { useScreenAskStore } from '../store/useScreenAskStore'
import { type ClearGuard, handleSlashCommand } from './shell-commands'
import { appendAssistantMessage, filesOnlyPrompt, isFailedTurn, toShortErrorMessage } from './shell-message-utils'
import { quickCommandIn, useQuickCommand } from './useQuickCommand'

type ElectronApi = ReturnType<typeof getElectronApi>
type NotifyFn = (type: 'info' | 'success' | 'warning' | 'error', message: string, title?: string) => void

type SendResponse = {
  content?: string
  id?: string
  role?: string
  crisisRegion?: CrisisRegion
  notice?: string
  photos?: string[]
}

type Params = {
  eAPI: ElectronApi
  messages: AppMessage[]
  setMessages: (messages: AppMessage[] | ((prev: AppMessage[]) => AppMessage[])) => void
  setBubble: ReturnType<typeof useChatStore.getState>['setBubble']
  setBubbleVisible: (v: boolean) => void
  setAppStatus: (status: AppStatus | ((prev: AppStatus) => AppStatus)) => void
  addNotification: NotifyFn
  setExpression: (expr: VTuberExpression, intensity?: number) => void
  scheduleExpressionReset: (fn: () => void, ms: number) => void
  reply: ReplyPerformance
}

function userMessage(content: string, source: MessageSource, previews: AppAttachmentPreview[] = []): AppMessage {
  return {
    id: crypto.randomUUID(),
    role: 'user',
    content,
    timestamp: Date.now(),
    source,
    ...(previews.length > 0 ? { attachmentPreviews: previews } : {}),
  }
}

/** Owns a chat turn end-to-end: dispatch, response/error handling, slash commands, and held speech. */
export function useShellMessaging({
  eAPI,
  messages,
  setMessages,
  setBubble,
  setBubbleVisible,
  setAppStatus,
  addNotification,
  setExpression,
  scheduleExpressionReset,
  reply,
}: Params) {
  const sendMessageSeqRef = useRef(0)
  // Sync mutex: appStatus only reflects 'thinking' after the next render, so two closures could race on 'idle'.
  const isSendingRef = useRef(false)
  const heldSpeechRef = useRef<{ text: string; at: number } | null>(null)
  const flushHeldSpeechRef = useRef<(() => void) | null>(null)
  // Typed while she is still answering: sent in order as each turn ends, never dropped.
  const queuedRef = useRef<
    Array<{ text: string; source: MessageSource; attachments: ChatAttachment[]; previews: AppAttachmentPreview[] }>
  >([])
  const [speechHeld, setSpeechHeld] = useState(false)

  // One warning per outage: the same notice rides every reply until the configured provider is back.
  const shownNoticeRef = useRef<string | undefined>(undefined)
  const handleSendResponse = useCallback(
    (response: SendResponse) => {
      if (response.crisisRegion) useChatStore.getState().setCrisisRegion(response.crisisRegion)
      if (response.notice && response.notice !== shownNoticeRef.current) addNotification('warning', response.notice)
      shownNoticeRef.current = response.notice
      const responseContent = stripActionTags(response.content ?? '')
      if (responseContent) {
        setBubble(responseContent, true, undefined, response.photos)
        // A failed turn is shown (bubble + error status from `chat:error`) but never filed as something she said.
        if (!isFailedTurn(response)) {
          setMessages((prev) => appendAssistantMessage(prev, { ...response, content: responseContent }))
        }
        setAppStatus((s) => (s === 'thinking' ? 'idle' : s))
      } else {
        setAppStatus('idle')
      }
      reply.replied(response.content ?? '')
    },
    [setBubble, setMessages, setAppStatus, reply, addNotification],
  )

  const handleSendError = useCallback(
    (error: unknown) => {
      setAppStatus('error')
      reply.drop()
      setExpression('sad')
      const msg = toDisplayError(error, t('shell.error.sendMessage'))
      const shortMsg = toShortErrorMessage(msg)

      setBubbleVisible(false)
      addNotification('error', shortMsg, t(isNetworkError(msg) ? 'shell.error.offlineTitle' : 'shell.error.commTitle'))
      scheduleExpressionReset(() => {
        setExpression('neutral')
        setAppStatus('idle')
      }, 4000)
    },
    [setAppStatus, setBubbleVisible, addNotification, setExpression, scheduleExpressionReset, reply],
  )

  const doClearHistory = useCallback(async (): Promise<boolean> => {
    const res = await eAPI.runtime.clearChatHistory().catch(() => null)
    if (res?.success !== true) {
      rendererLog.warn('[useAppShell] failed to clear chat history')
      return false
    }
    setMessages([])
    return true
  }, [eAPI.runtime, setMessages])

  const clearGuardRef = useRef<ClearGuard>({ armedAt: null })
  const handleCommand = useCallback(
    (text: string): boolean =>
      handleSlashCommand({
        text,
        messages,
        clearGuard: clearGuardRef.current,
        doClearHistory,
        setBubbleVisible,
        addNotification,
        setAppStatus,
        onEffectCommand: (effect) => {
          useEffectsStore.getState().applyMatchEffect({ effect, mode: 'toggle' })
        },
        onScreenAsk: () => void useScreenAskStore.getState().start(),
      }),
    [doClearHistory, messages, addNotification, setAppStatus, setBubbleVisible],
  )

  const endTurn = useCallback(() => {
    isSendingRef.current = false
    queueMicrotask(() => flushHeldSpeechRef.current?.())
  }, [])

  const runTurn = useCallback(
    async (
      normalizedText: string,
      source: MessageSource,
      seq: number,
      attachments: ChatAttachment[] = [],
      previews: AppAttachmentPreview[] = [],
    ) => {
      try {
        const files = attachments.length > 0 ? attachments : undefined
        const imagePreviews = previews.filter(
          (preview): preview is Extract<AppAttachmentPreview, { mimeType: string }> => 'mimeType' in preview,
        )
        const response =
          imagePreviews.length > 0
            ? await eAPI.runtime.sendChatMessage(normalizedText, files, source, imagePreviews)
            : await eAPI.runtime.sendChatMessage(normalizedText, files, source)
        if (sendMessageSeqRef.current === seq) handleSendResponse(response)
      } catch (error) {
        if (sendMessageSeqRef.current === seq) handleSendError(error)
      } finally {
        // Turn ends only here; tying it to appStatus === 'idle' depended on a UI transition that might never come.
        // A cancelled turn already ended in `cancelTurn`; ending it again would free the mutex of the next one.
        if (sendMessageSeqRef.current === seq) endTurn()
      }
    },
    [eAPI.runtime, endTurn, handleSendResponse, handleSendError],
  )

  /** Hands the words to the turn that is running. `false`: it ended without reading them, so they still need a turn. */
  const joinTurn = useCallback(
    async (text: string, source: MessageSource): Promise<boolean> => {
      const answer = await eAPI.runtime.steerChatMessage(text).catch(() => null)
      if (!answer?.taken) return false
      setMessages((prev) => [...prev, { ...userMessage(text, source), joined: true }])
      if (answer.crisisRegion) useChatStore.getState().setCrisisRegion(answer.crisisRegion)
      return true
    },
    [eAPI.runtime, setMessages],
  )

  const sendWhileBusy = useCallback(
    async (text: string, source: MessageSource, attachments: ChatAttachment[], previews: AppAttachmentPreview[]) => {
      // The composer already cleared its input: returning here lost what was typed, without a word.
      addNotification('info', text, t('shell.presence.held'))
      // Steering carries text only: a turn with files waits for the current turn to end.
      if (attachments.length === 0 && !text.startsWith('/') && (await joinTurn(text, source))) return
      queuedRef.current.push({ text, source, attachments, previews })
      if (!isSendingRef.current) flushHeldSpeechRef.current?.()
    },
    [addNotification, joinTurn],
  )

  const runQuickCommand = useQuickCommand(eAPI, addNotification)
  const sendMessage = useCallback(
    async (
      text: string,
      source: MessageSource = 'text',
      attachments: ChatAttachment[] = [],
      previews: AppAttachmentPreview[] = [],
    ) => {
      const trimmed = text.trim()
      const hasFiles = attachments.length > 0
      if (!trimmed && !hasFiles) return
      const normalizedText = trimmed || filesOnlyPrompt(attachments)
      const quick = hasFiles ? null : quickCommandIn(normalizedText)
      if (quick && (await runQuickCommand(quick))) return
      if (isSendingRef.current) {
        await sendWhileBusy(normalizedText, source, attachments, previews)
        return
      }
      isSendingRef.current = true

      if (!hasFiles && normalizedText.startsWith('/') && handleCommand(normalizedText)) {
        endTurn()
        return
      }

      const seq = ++sendMessageSeqRef.current

      setMessages((prev) => [...prev, userMessage(normalizedText, source, previews)])
      setAppStatus('thinking')
      reply.begin(true)
      setExpression('thinking')
      setBubble('...', true)
      await runTurn(normalizedText, source, seq, attachments, previews)
    },
    [
      runQuickCommand,
      runTurn,
      sendWhileBusy,
      endTurn,
      handleCommand,
      setMessages,
      setAppStatus,
      setBubble,
      setExpression,
      reply,
    ],
  )

  // Stop pressed: the UI leaves "thinking" now, without waiting for a backend that may be stuck; the
  // seq bump makes the aborted turn's late reply land nowhere.
  const cancelTurn = useCallback((): Promise<void> => {
    // Not only our own send: a barge-in reply runs in the backend under this window too, and is cancelled the same way.
    if (isSendingRef.current) {
      sendMessageSeqRef.current++
      endTurn()
      setBubbleVisible(false) // the "..." placeholder; a reply already on screen (stop while speaking) stays
    }
    setAppStatus((s) => (s === 'thinking' || s === 'acting' ? 'idle' : s))
    reply.drop()
    setExpression('neutral')
    return eAPI.runtime.cancelChatMessage().then(
      () => undefined,
      () => {
        rendererLog.warn('[useShellMessaging] chat cancel failed')
      },
    )
  }, [eAPI.runtime, endTurn, setAppStatus, setBubbleVisible, setExpression, reply])

  // Switching/creating/deleting a conversation drops the in-flight turn locally so a late
  // response or event from the old conversation cannot land in the reloaded session.
  const resetTurn = useCallback(() => {
    sendMessageSeqRef.current++
    queuedRef.current = []
    heldSpeechRef.current = null
    setSpeechHeld(false)
    endTurn()
    setBubbleVisible(false)
    setAppStatus((s) => (s === 'thinking' || s === 'acting' ? 'idle' : s))
    reply.drop()
  }, [endTurn, reply, setAppStatus, setBubbleVisible])

  // Releases only the LAST held utterance; past HELD_SPEECH_TTL_MS it's dropped with a log instead.
  flushHeldSpeechRef.current = () => {
    const queued = isSendingRef.current ? undefined : queuedRef.current.shift()
    if (queued) {
      void sendMessage(queued.text, queued.source, queued.attachments, queued.previews)
      return
    }
    const held = heldSpeechRef.current
    if (!held || isSendingRef.current) return

    heldSpeechRef.current = null
    setSpeechHeld(false)

    if (isHeldSpeechStale(held.at, Date.now())) {
      rendererLog.info('[STT] fala guardada expirou antes do turno liberar', {
        ageMs: Date.now() - held.at,
        chars: held.text.length,
      })
      return
    }
    rendererLog.info('[STT] soltando a fala guardada agora que o turno terminou', { chars: held.text.length })
    void sendMessage(held.text, 'voice')
  }

  const holdSpeech = useCallback(
    async (text: string) => {
      // An order does not wait for her to finish: "abaixa o som" is often said about the answer itself.
      const quick = quickCommandIn(text)
      if (quick && (await runQuickCommand(quick))) return
      const at = Date.now()
      setSpeechHeld(true)
      if (isSendingRef.current && (await joinTurn(text, 'voice'))) {
        setSpeechHeld(heldSpeechRef.current !== null)
        return
      }
      heldSpeechRef.current = { text, at }
      if (!isSendingRef.current) flushHeldSpeechRef.current?.()
    },
    [runQuickCommand, joinTurn],
  )

  return { sendMessage, cancelTurn, resetTurn, doClearHistory, isSendingRef, speechHeld, holdSpeech }
}
