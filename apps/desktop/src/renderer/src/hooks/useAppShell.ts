import { t } from '@mika/sdk/i18n'
import { useCallback, useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AppAttachmentPreview } from '../components/app/app-shell.types'
import { type StoredChatMessage, toHistoryMessages } from '../components/chat-history-panel-utils'
import { useEmojiReactions } from '../components/EmojiReaction'
import { replayImagePreviews } from '../lib/attachment-replay'
import { useChatSessionSync } from '../lib/chat-session-sync'
import { conversationPhase } from '../lib/conversation'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useChatStore } from '../store/useChatStore'
import { useTrackingStore } from '../store/useTrackingStore'
import { useUIStore } from '../store/useUIStore'
import { needsNeuralVadFeed } from './shell-config-sync'
import { useAcpAvatarReactions } from './useAcpAvatarReactions'
import { useAudioPlayback } from './useAudioPlayback'
import { useChatBubbles } from './useChatBubbles'
import { useDesktopShellBootstrap } from './useDesktopShellBootstrap'
import { useGlobalShortcuts } from './useGlobalShortcuts'
import { useMikaEvents } from './useMikaEvents'
import { useMouseTracking } from './useMouseTracking'
import { useReplyPerformance } from './useReplyPerformance'
import { useShellEvents } from './useShellEvents'
import { useShellMessaging } from './useShellMessaging'
import { useShellMic } from './useShellMic'
import { useShellStatusSync } from './useShellStatusSync'
import { useShellUiActions } from './useShellUiActions'
import { useShellUiState } from './useShellUiState'
import { useShellVoice } from './useShellVoice'
import { useShellVoiceConfig } from './useShellVoiceConfig'
import { useTimeoutRef } from './useTransientFlag'
import { useTypingNow } from './useTypingNow'

export function useAppShell() {
  const eAPIRef = useRef<ReturnType<typeof getElectronApi> | null>(null)
  eAPIRef.current ??= getElectronApi()
  const eAPI = eAPIRef.current

  const { messages, setMessages, setBubble, setBubbleVisible, appStatus, setAppStatus, activeTool, sessionUsage } =
    useChatStore(
      useShallow((s) => ({
        messages: s.messages,
        setMessages: s.setMessages,
        setBubble: s.setBubble,
        setBubbleVisible: s.setBubbleVisible,
        appStatus: s.appStatus,
        setAppStatus: s.setAppStatus,
        activeTool: s.activeTool,
        sessionUsage: s.sessionUsage,
      })),
    )

  const showInput = useUIStore((s) => s.showInput)
  const setShowInput = useUIStore((s) => s.setShowInput)
  const showHistory = useUIStore((s) => s.showHistory)
  const setShowHistory = useUIStore((s) => s.setShowHistory)
  const pinned = useUIStore((s) => s.pinned)
  const setPinned = useUIStore((s) => s.setPinned)
  const toggleOverlay = useUIStore((s) => s.toggleOverlay)
  const closeOverlays = useUIStore((s) => s.closeOverlays)
  const addNotification = useUIStore((s) => s.addNotification)
  const notifications = useUIStore((s) => s.notifications)
  const dismissNotification = useUIStore((s) => s.dismissNotification)

  const mouseTracking = useTrackingStore((s) => s.mouseTrackingEnabled)

  const uiState = useShellUiState()
  const { input, setInput, expression, expressionIntensity, cue, mousePosRef } = uiState
  const { live2dModelPath, setLive2dModelPath, backgroundMode, setBackgroundMode } = uiState
  const { backgroundSolidColor, setBackgroundSolidColor, capabilities, setCapabilities } = uiState
  const { mikaReady, setMikaReady, volumeRef, ttsVolumeRef } = uiState
  // Single expression-reset timer shared across response/error/interaction/vision paths to avoid races on `expression`.
  const { set: scheduleExpressionReset } = useTimeoutRef()

  const { reactions, spawnReaction } = useEmojiReactions()

  const {
    voiceConfigLoaded,
    sttEnabled,
    inputMode,
    voiceLang,
    asrProvider,
    autoMuteDuringTts,
    interruptionEnabled,
    vadThreshold,
    vadSilenceMs,
    vadEndpointingEnabled,
    wake,
    smartTurnEnabled,
    adaptiveEndpointing,
    vadEngine,
    vadIgnoreTyping,
    offlineMode,
    inputDeviceId,
  } = useShellVoiceConfig(eAPI, ttsVolumeRef)

  const { micEnabled, setMicEnabled, handleToggleMic, handleSetMic } = useShellMic({
    eAPI,
    voiceConfigLoaded,
    sttEnabled,
    inputMode,
  })

  // Barge-in opens the mic too: with the mic toggled off it kept listening (and "being interrupted").
  const {
    enqueue: enqueueTTS,
    stopAll: stopTTS,
    isPlaying: ttsIsPlaying,
    vowelsRef,
  } = useAudioPlayback(
    volumeRef,
    needsNeuralVadFeed({ interruptionEnabled, vadEngine, vadIgnoreTyping, micEnabled }),
    ttsVolumeRef,
    inputDeviceId,
  )

  const { reply, setExpression, onSentence, tone } = useReplyPerformance({
    setFace: uiState.setExpression,
    poseCue: uiState.poseCue,
    voicePlaying: ttsIsPlaying,
  })

  const { sendMessage, cancelTurn, resetTurn, doClearHistory, isSendingRef, speechHeld, holdSpeech } =
    useShellMessaging({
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
    })

  const reloadSessionMessages = useCallback(
    (rows: StoredChatMessage[]) => {
      resetTurn()
      const mapped = toHistoryMessages(rows)
        .filter((message) => message.role === 'user' || message.role === 'assistant')
        .map((message) => ({ ...message, role: message.role as 'user' | 'assistant' }))
      setMessages(mapped)
      setBubble('', false)
      setBubbleVisible(false)
    },
    [resetTurn, setMessages, setBubble, setBubbleVisible],
  )

  const syncExternallySwitchedSession = useCallback(() => {
    void eAPI.runtime
      .getChatHistory()
      .then((result) => reloadSessionMessages(result.messages || []))
      .catch((error: unknown) => rendererLog.warn('[useAppShell] session sync failed', { error }))
  }, [eAPI.runtime, reloadSessionMessages])
  useChatSessionSync(syncExternallySwitchedSession)

  // Emptying the local audio queue is not enough: the backend still has sentences to synthesize, and she
  // would start talking again. Awaited before a new turn, so the stop never lands on the new answer.
  const stopSpeaking = useCallback(async () => {
    stopTTS()
    await eAPI.runtime.stopSpeaking().catch(() => rendererLog.warn('[useAppShell] stop speaking failed'))
  }, [eAPI.runtime, stopTTS])

  const voiceParamsA = {
    voiceLang,
    asrProvider,
    inputDeviceId,
    vadThreshold,
    vadSilenceMs,
    vadEndpointingEnabled,
    wake,
    smartTurnEnabled,
    adaptiveEndpointing,
    offlineMode,
    micEnabled,
    inputMode,
  }
  const voiceParamsB = { eAPI, setMicEnabled, appStatus, ttsIsPlaying, stopSpeaking, isSendingRef, holdSpeech }
  const voiceParams = { ...voiceParamsA, ...voiceParamsB, sendMessage, addNotification }
  const { vadIsSpeaking, setSpeechPaused } = useShellVoice(voiceParams)

  const uiActionsParamsA = { eAPI, input, setInput, showInput, closeOverlays, stopSpeaking, sendMessage }
  const uiActionsParamsB = { setPinned, setMicEnabled, setExpression, spawnReaction }
  const uiActionsParams = { ...uiActionsParamsA, ...uiActionsParamsB, scheduleExpressionReset, mousePosRef }
  const { closeOverlaysWrapper, handleSend, handleSendText, handleTogglePin, handleAvatarInteract, handleMouseTrack } =
    useShellUiActions(uiActionsParams)

  // Dock stop: silences her and cuts the turn in flight, so a stuck "thinking" is never a dead end.
  const stopTurn = useCallback(() => {
    void stopSpeaking()
    void cancelTurn()
  }, [stopSpeaking, cancelTurn])

  // Edit/regenerate from history: wait for the in-flight turn to actually stop before truncating,
  // otherwise the old reply could land after the cut and resurrect the removed messages.
  const cancelActiveTurn = useCallback(async () => {
    if (isSendingRef.current) await cancelTurn()
  }, [cancelTurn, isSendingRef])
  const sendEditedMessage = useCallback(
    (text: string, previews?: AppAttachmentPreview[]) => {
      const replay = replayImagePreviews(previews)
      void sendMessage(text, 'text', replay.attachments, replay.previews)
    },
    [sendMessage],
  )

  useShellStatusSync({
    appStatus,
    setAppStatus,
    ttsIsPlaying,
    offlineMode,
    vadIsSpeaking,
    micEnabled,
  })

  useEffect(() => {
    setSpeechPaused(ttsIsPlaying && autoMuteDuringTts)
  }, [ttsIsPlaying, autoMuteDuringTts, setSpeechPaused])

  // Edge dock talk (Ctrl+Shift+Space): opens, never toggles — pressed twice mid-game it must not close the chat.
  const handleDockTalk = useCallback(() => {
    setShowInput(true)
    handleSetMic(true)
  }, [setShowInput, handleSetMic])

  const { toggleBubbles } = useChatBubbles()
  useGlobalShortcuts({
    onToggleInput: () => toggleOverlay('input'),
    onToggleMic: handleToggleMic,
    onToggleHistory: () => toggleOverlay('history'),
    onToggleBubbles: toggleBubbles,
    onToggleFullscreen: () => void eAPI.shell.window?.toggleFullscreen?.(),
    onHide: closeOverlaysWrapper,
    // Same path as holding the dock mic button (`CommandDock` pttMode → onSetMic).
    onPushToTalk: inputMode === 'ptt' && sttEnabled ? handleSetMic : undefined,
    onDockTalk: handleDockTalk,
  })

  useDesktopShellBootstrap({
    setBackgroundMode,
    setBackgroundSolidColor,
    setCapabilities,
    setLive2dModelPath,
    setMikaReady,
  })

  useMikaEvents({
    enqueueTTS,
    setExpression,
    reply,
    onSentence,
    stopTTS,

    onTTSError: (message) => addNotification('error', message, t('shell.neuralWheel.notice.audio')),
  })

  const { live2dReady } = useShellEvents({
    platform: eAPI.platform,
    spawnReaction,
    setExpression,
    scheduleExpressionReset,
  })

  useAcpAvatarReactions({
    speaking: appStatus === 'speaking' || ttsIsPlaying,
    setExpression,
    scheduleExpressionReset,
  })

  useMouseTracking(mouseTracking, handleMouseTrack)

  const typing = useTypingNow(input)
  const phase = conversationPhase({
    appStatus,
    speaking: appStatus === 'speaking' || ttsIsPlaying,
    pondering: expression === 'thinking',
    addressed: vadIsSpeaking || typing,
  })

  // Grouped so the final return stays a single spread instead of one 40-line property list.
  const composerApi = { input, setInput, sendMessage, handleSend, handleSendText }
  const voiceApi = { micEnabled, sttEnabled, inputMode, inputDeviceId, vadIsSpeaking, speechHeld, voiceLang }
  const voiceHandlers = { handleToggleMic, handleSetMic, ttsIsPlaying, stopSpeaking, stopTurn }
  const chatApi = { appStatus, expression, expressionIntensity, cue, phase, tone, messages, activeTool, sessionUsage }
  const overlayApi = { mouseTracking, pinned, showInput, setShowInput, showHistory, setShowHistory, toggleOverlay }
  const avatarApi = { mikaReady, live2dModelPath, backgroundMode, backgroundSolidColor, capabilities, live2dReady }
  const avatarRefs = { volumeRef, vowelsRef, mousePosRef, reactions, handleAvatarInteract }

  return {
    ...composerApi,
    ...voiceApi,
    ...voiceHandlers,
    ...chatApi,
    ...overlayApi,
    ...avatarApi,
    ...avatarRefs,
    closeOverlays: closeOverlaysWrapper,
    notifications,
    dismiss: dismissNotification,
    handleTogglePin,
    handleClearHistory: doClearHistory,
    handleChatSessionChanged: reloadSessionMessages,
    cancelActiveTurn,
    sendEditedMessage,
  }
}
