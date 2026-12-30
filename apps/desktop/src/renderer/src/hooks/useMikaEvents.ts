import { t } from '@mika/sdk/i18n'
import { useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { parseInterruption, parseTtsFallback, shouldShowInterruption } from '../components/hud/voice-turn'
import { sanitizeStreamBatch, stripActionTags } from '../lib/avatar-tags'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { isForegroundToolEvent } from '../lib/tool-call-origin'
import { isTopic } from '../lib/topic-timing'
import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'
import { useVoiceTurnStore } from '../store/useVoiceTurnStore'
import { accumulateSessionUsage, aggregateChunks, type UseMikaEventsProps } from './mika-events-helpers'
import {
  subscribeNotices,
  subscribeThinkingEvents,
  subscribeToolEvents,
  subscribeTTSAudio,
} from './mika-events-subscriptions'
import { useTimeoutRef } from './useTransientFlag'

export function useMikaEvents({
  enqueueTTS,
  setExpression,
  reply,
  onSentence,
  onTTSError,
  stopTTS,
}: UseMikaEventsProps) {
  const { set: setToolClearTimer, clear: clearToolClearTimer } = useTimeoutRef()
  const { set: setNeutralTimer, clear: clearNeutralTimer } = useTimeoutRef()
  const streamUiActiveRef = useRef(false)
  const onTTSErrorRef = useRef(onTTSError)
  const stopTTSRef = useRef(stopTTS)
  const lastExplicitStopAtRef = useRef(0)
  useEffect(() => {
    stopTTSRef.current = stopTTS
  }, [stopTTS])

  const { setAppStatus, setBubble, setBubbleVisible, setMessages, setActiveTool, setSessionUsage } = useChatStore(
    useShallow((s) => ({
      setAppStatus: s.setAppStatus,
      setBubble: s.setBubble,
      setBubbleVisible: s.setBubbleVisible,
      setMessages: s.setMessages,
      setActiveTool: s.setActiveTool,
      setSessionUsage: s.setSessionUsage,
    })),
  )
  const addNotification = useUIStore((s) => s.addNotification)

  const enqueueTTSRef = useRef(enqueueTTS)
  useEffect(() => {
    enqueueTTSRef.current = enqueueTTS
  }, [enqueueTTS])
  useEffect(() => {
    onTTSErrorRef.current = onTTSError
  }, [onTTSError])

  useEffect(() => {
    let chunkCount = 0

    const eAPI = getElectronApi()
    const aggregator = aggregateChunks()

    // Raw, untouched — a tag can split across two flushes (`<|SM` + `UG|>`), so sanitizing has to
    // re-run over the whole accumulation, never just the newest batch.
    let rawAccumulated = ''
    // A turn ends without an `onAssistantMessage`, so each one has to start from a clean slate: the
    // second reply used to be glued to the first, and its pose was never read.
    const resetStream = () => {
      aggregator.flush()
      rawAccumulated = ''
      streamUiActiveRef.current = false
    }
    aggregator.onFlush((batch: string) => {
      if (chunkCount > 30) {
        rendererLog.warn(`Stream render pressure: ${chunkCount} chunks since last flush`)
      }
      chunkCount = 0
      rawAccumulated += batch
      reply.read(rawAccumulated)
      useChatStore.setState({ bubbleText: sanitizeStreamBatch(rawAccumulated) })
    })

    const unsubTTS = subscribeTTSAudio(eAPI, setAppStatus, enqueueTTSRef, onSentence, onTTSErrorRef)

    const unsubChunk = eAPI.runtime.onChatStreamChunk(({ text, origin }) => {
      chunkCount++
      // Proactive speech streams text like any turn but isn't "thinking" about anyone's question.
      if (!isForegroundToolEvent(origin)) return
      if (!streamUiActiveRef.current) {
        streamUiActiveRef.current = true
        setAppStatus('thinking')
        setBubbleVisible(true)
      }
      aggregator.push(text)
    })

    const { unsubThinkingStart, unsubThinkingStop } = subscribeThinkingEvents(eAPI, {
      setAppStatus,
      setActiveTool,
      setBubbleVisible,
      onTurnStart: () => {
        resetStream()
        useChatStore.setState({ bubblePhotos: [] })
        clearNeutralTimer()
        reply.begin(true)
        setExpression('thinking')
      },
      onTurnEnd: () => {
        aggregator.flush()
        reply.end()
      },
    })

    const unsubExpr = eAPI.runtime.onAvatarExpression((data) => {
      const payload = data as typeof data & { intensity?: number }
      setExpression(payload.expression, payload.intensity)
    })

    const unsubExternal = eAPI.runtime.onExternalUserMessage?.(({ content }) =>
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content, timestamp: Date.now() }]),
    )

    const unsubMsg = eAPI.runtime.onAssistantMessage(({ content, timestamp, usage, topic, photos }) => {
      resetStream()
      if (content) {
        reply.begin()
        reply.replied(content)
      }
      if (usage) {
        setSessionUsage((prev) => accumulateSessionUsage(prev, usage))
      }
      if (content) {
        const displayContent = stripActionTags(content)
        setMessages((prev) => {
          const last = prev[prev.length - 1]
          if (last?.role === 'assistant' && last.content === displayContent) return prev
          return [...prev, { id: crypto.randomUUID(), role: 'assistant', content: displayContent, timestamp, photos }]
        })

        // Fade is the bubble's own job (`hud/bubble-timing.ts`): reading time counted from here,
        // and never while she is still speaking it.
        setBubble(displayContent, true, isTopic(topic) ? topic : undefined, photos)
      }
      setAppStatus((s) => (s === 'thinking' ? 'idle' : s))
      setActiveTool(null)
      useChatStore.getState().resetTurnSteps()
    })

    const { unsubToolCall, unsubToolResult } = subscribeToolEvents(eAPI, {
      setActiveTool,
      setAppStatus,
      setToolClearTimer,
      clearToolClearTimer,
      addNotification,
    })

    const unsubChatError = eAPI.runtime.onChatError?.(({ message }) => {
      resetStream()
      reply.drop()
      setAppStatus('error')
      setExpression('sad')
      setActiveTool(null)
      useChatStore.getState().resetTurnSteps()
      const shortMsg = message.length > 120 ? t('shell.error.processFailed') : message

      setBubbleVisible(false)
      addNotification('error', shortMsg, t('shell.error.commTitle'))
      setNeutralTimer(() => {
        setExpression('neutral')
        setAppStatus('idle')
      }, 4000)
    })

    const unsubForceStop = eAPI.runtime.onForceStopTts?.(({ reason }) => {
      lastExplicitStopAtRef.current = reason ? Date.now() : 0
      stopTTSRef.current?.()
      // Only a barge-in ends the turn on screen. A stop button or a mute silences the voice; the text goes on.
      if (reason) return
      resetStream()
      reply.drop()
      setAppStatus('idle')
      setExpression('neutral')
    })

    const unsubInterruption = eAPI.runtime.onInterruption?.((payload) => {
      const notice = parseInterruption(payload)
      if (!notice) return
      if (!shouldShowInterruption(lastExplicitStopAtRef.current, Date.now())) return
      if (!useVoiceTurnStore.getState().showInterruption(notice)) return
      addNotification(
        'info',
        t('shell.voice.interruptedHeard', { transcript: notice.transcript }),
        t('shell.voice.interrupted.title'),
      )
    })

    const unsubTtsFallback = eAPI.runtime.onTtsFallback?.((payload) => {
      const notice = parseTtsFallback(payload)
      if (!notice) return
      if (!useVoiceTurnStore.getState().showFallback(notice)) return
      addNotification(
        'warning',
        t('shell.voice.fallback.notice', {
          requestedProvider: notice.requestedProvider,
          actualProvider: notice.actualProvider,
          reason: notice.reason ?? t('shell.voice.fallback.unknownReason'),
        }),
        t('shell.voice.fallback.title'),
      )
    })

    const { unsubNotification } = subscribeNotices(eAPI, addNotification)

    const cleanups: Array<(() => void) | undefined> = [
      unsubForceStop,
      unsubInterruption,
      unsubTtsFallback,
      unsubNotification,
      unsubTTS,
      unsubChunk,
      unsubExpr,
      unsubMsg,
      unsubExternal,
      unsubToolCall,
      unsubToolResult,
      unsubThinkingStart,
      unsubThinkingStop,
      unsubChatError,
    ]
    return () => {
      aggregator.reset()
      for (const fn of cleanups) fn?.()
      clearNeutralTimer()
      clearToolClearTimer()
    }
  }, [
    setAppStatus,
    setBubble,
    setBubbleVisible,
    setMessages,
    setActiveTool,
    setSessionUsage,
    setExpression,
    addNotification,
    setNeutralTimer,
    clearNeutralTimer,
    setToolClearTimer,
    clearToolClearTimer,
    reply,
    onSentence,
  ])
}
