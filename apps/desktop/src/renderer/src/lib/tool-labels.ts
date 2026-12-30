import { type TranslationDict, t } from '@mika/sdk/i18n'

const TOOL_LABEL_KEYS: Record<string, keyof TranslationDict> = {
  vision_capture: 'shell.toolLabel.vision_capture',
  vision_read: 'shell.toolLabel.vision_read',
  selfie: 'shell.toolLabel.selfie',
  person_catalog: 'shell.toolLabel.person_catalog',
  steam: 'shell.toolLabel.steam',
  game_knowledge: 'shell.toolLabel.game_knowledge',
  recommend_media: 'shell.toolLabel.recommend_media',
  user_profile: 'shell.toolLabel.user_profile',
  mood: 'shell.toolLabel.mood',
  track_gamer_mood: 'shell.toolLabel.track_gamer_mood',
  get_system_info: 'shell.toolLabel.get_system_info',
  memory_console: 'shell.toolLabel.memory_console',
  past_chats: 'shell.toolLabel.past_chats',
  content: 'shell.toolLabel.content',
  collaboration: 'shell.toolLabel.collaboration',
  match_effect: 'shell.toolLabel.match_effect',
  avatar: 'shell.toolLabel.avatar',
  game_session: 'shell.toolLabel.game_session',
  play_minigame: 'shell.toolLabel.play_minigame',
  clear_history: 'shell.toolLabel.clear_history',
  voice: 'shell.toolLabel.voice',
  desktop: 'shell.toolLabel.desktop',
  reminder: 'shell.toolLabel.reminder',
  web: 'shell.toolLabel.web',
  widget: 'shell.toolLabel.widget',
  ask: 'shell.toolLabel.ask',
  task_steps: 'shell.toolLabel.task_steps',
  code: 'shell.toolLabel.code',
  computer: 'shell.toolLabel.computer',
  pc_control: 'shell.toolLabel.pc_control',
  routine: 'shell.toolLabel.routine',
  topic_note: 'shell.toolLabel.topic_note',
  skill: 'shell.toolLabel.skill',
  speak: 'shell.toolLabel.speak',
  delegate: 'shell.toolLabel.delegate',
  delegate_code: 'shell.toolLabel.delegate_code',
  list_code_agents: 'shell.toolLabel.list_code_agents',
  stop_code_agent: 'shell.toolLabel.stop_code_agent',
  needs: 'shell.toolLabel.needs',
  habits: 'shell.toolLabel.habits',
  app_update: 'shell.toolLabel.app_update',
  export_data: 'shell.toolLabel.export_data',
  list_memories: 'shell.toolLabel.list_memories',
  calculator: 'shell.toolLabel.calculator',
  dice: 'shell.toolLabel.dice',
  unit_converter: 'shell.toolLabel.unit_converter',
  read_more: 'shell.toolLabel.read_more',
  market_quote: 'shell.toolLabel.market_quote',
  anime: 'shell.toolLabel.anime',
  weather: 'shell.toolLabel.weather',
  day_briefing: 'shell.toolLabel.day_briefing',
  now_playing: 'shell.toolLabel.now_playing',
  computer_audio: 'shell.toolLabel.computer_audio',
}

/** Localized "what she is doing" line for a tool; an unmapped tool keeps its raw name. */
export function getFriendlyToolLabel(toolName: string): string {
  const key = TOOL_LABEL_KEYS[toolName]
  return key ? t(key) : toolName
}

/** The labels are written for the live "working on it" status; once it ended the dots read wrong. */
export const finishedToolLabel = (toolName: string): string => getFriendlyToolLabel(toolName).replace(/(\.\.\.|…)$/, '')
