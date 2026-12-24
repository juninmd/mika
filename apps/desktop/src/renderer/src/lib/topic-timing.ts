import { getElectronApi } from './shell-api'

/** What she can start talking about on her own — the groups of `brain/awareness/topic_timing.rs`. */
export const TOPICS = ['chat', 'game', 'screen', 'system', 'people'] as const
export type Topic = (typeof TOPICS)[number]
export type TimingFeedback = 'later' | 'good'
export type TopicLevels = Partial<Record<Topic, number>>

export const TOPIC_TIMING_PATH = 'character.topicTiming'
const MIN_LEVEL = -1
const MAX_LEVEL = 4

export const isTopic = (value: unknown): value is Topic => TOPICS.includes(value as Topic)

/** The stored levels that differ from normal; anything malformed counts as normal. */
export function readLevels(raw: unknown): TopicLevels {
  const stored = (raw ?? {}) as Record<string, unknown>
  const levels: TopicLevels = {}
  for (const topic of TOPICS) {
    const level = stored[topic]
    if (typeof level === 'number' && Number.isInteger(level) && level !== 0) {
      levels[topic] = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, level))
    }
  }
  return levels
}

/** "Not now" doubles the wait for this topic; "good timing" takes one step back. */
export function nextLevel(level: number, feedback: TimingFeedback): number {
  return feedback === 'later' ? Math.min(MAX_LEVEL, level + 1) : Math.max(MIN_LEVEL, level - 1)
}

export async function saveTimingFeedback(topic: Topic, feedback: TimingFeedback): Promise<void> {
  const { runtime } = getElectronApi()
  const { config } = await runtime.getSettingsConfig()
  const character = (config as Record<string, unknown>).character as Record<string, unknown> | undefined
  const levels = readLevels(character?.topicTiming)
  await runtime.saveSetting(TOPIC_TIMING_PATH, { ...levels, [topic]: nextLevel(levels[topic] ?? 0, feedback) })
}
