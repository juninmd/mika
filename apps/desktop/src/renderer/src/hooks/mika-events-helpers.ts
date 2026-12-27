import type { UsageMetadata, VTuberExpression } from '@mika/sdk/contracts'
import type { SessionUsage } from '../components/app/app-shell.types'
import type { ReplyPerformance } from '../lib/reply-performance'
import { useChatStore } from '../store/useChatStore'
import type { SpeechDelivery } from './shout-effect'
import type { SpokenSentence } from './useReplyPerformance'

export type UseMikaEventsProps = {
  enqueueTTS: (
    audio: string,
    mimeType: string,
    words?: Array<{ word: string; offset_ms: number; duration_ms: number }>,
    delivery?: SpeechDelivery,
    onStart?: () => void,
  ) => void
  reply: ReplyPerformance
  onSentence: (sentence: SpokenSentence) => void
  setExpression: (expr: VTuberExpression, intensity?: number) => void
  onTTSError?: (message: string) => void
  stopTTS?: () => void
}

const STREAM_FLUSH_INTERVAL_MS = 48
const STREAM_FLUSH_CHARS = 96

const BUBBLE_MIN_DWELL_MS = 4_000
const BUBBLE_MAX_DWELL_MS = 30_000

const BUBBLE_MS_PER_CHAR = 55

export function bubbleDwellMs(text: string): number {
  return Math.min(BUBBLE_MAX_DWELL_MS, Math.max(BUBBLE_MIN_DWELL_MS, text.length * BUBBLE_MS_PER_CHAR))
}

export function aggregateChunks() {
  let buffer = ''
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  let flushCallback: ((text: string) => void) | null = null

  const flush = () => {
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (buffer && flushCallback) {
      flushCallback(buffer)
      buffer = ''
    }
  }

  return {
    push: (chunk: string) => {
      buffer += chunk
      if (buffer.length >= STREAM_FLUSH_CHARS) {
        flush()
        return
      }
      flushTimer ??= setTimeout(flush, STREAM_FLUSH_INTERVAL_MS)
    },
    onFlush: (cb: (text: string) => void) => {
      flushCallback = cb
    },
    flush,
    reset: () => {
      buffer = ''
      if (flushTimer) clearTimeout(flushTimer)
      flushTimer = null
    },
  }
}

export function updateActiveTool({
  name,
  success,
  durationMs,
  finishedAt,
}: {
  name: string
  success?: boolean
  durationMs?: number
  finishedAt: number
}) {
  const currentActive = useChatStore.getState().activeTool
  useChatStore.getState().setActiveTool(
    currentActive && currentActive.name === name
      ? {
          ...currentActive,
          finishedAt,
          durationMs: durationMs ?? finishedAt - currentActive.startedAt,
          success: success ?? true,
        }
      : currentActive,
  )
}

export function accumulateSessionUsage(prev: SessionUsage, usage: UsageMetadata): SessionUsage {
  return {
    promptTokens: prev.promptTokens + usage.promptTokens,
    completionTokens: prev.completionTokens + usage.completionTokens,
    totalTokens: prev.totalTokens + usage.totalTokens,
    costUsd: prev.costUsd + (usage.costUsd ?? 0),
    turns: prev.turns + 1,

    lastPromptTokens: usage.promptTokens,

    contextWindow: usage.contextWindow ?? 0,

    unknownCostTurns: prev.unknownCostTurns + (usage.costUsd === undefined ? 1 : 0),
  }
}
