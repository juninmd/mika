/** What Mika can hold while she works on something; drawn by `components/avatar/activity`. */
export type ActivityObject =
  | 'magnifier'
  | 'album'
  | 'spellbook'
  | 'polaroid'
  | 'camera'
  | 'binoculars'
  | 'clock'
  | 'calculator'
  | 'die'
  | 'gamepad'
  | 'popcorn'
  | 'notepad'
  | 'remote'
  | 'wrench'
  | 'mug'
  | 'wand'
  | 'megaphone'
  | 'duster'
  | 'box'
  | 'microphone'
  | 'lightstick'

/**
 * The tool she is running → the object that shows it. Left out on purpose: tools that already move her
 * (`avatar`), open a table of their own (`play_minigame`) or belong to the coding desk (`code`).
 */
const TOOL_OBJECTS: Readonly<Record<string, ActivityObject>> = {
  web: 'magnifier',
  read_more: 'magnifier',
  game_knowledge: 'magnifier',
  memory_console: 'album',
  past_chats: 'album',
  list_memories: 'album',
  user_profile: 'album',
  skill: 'spellbook',
  person_catalog: 'polaroid',
  vision_capture: 'camera',
  vision_read: 'binoculars',
  reminder: 'clock',
  routine: 'clock',
  calculator: 'calculator',
  unit_converter: 'calculator',
  market_quote: 'calculator',
  dice: 'die',
  steam: 'gamepad',
  game_session: 'gamepad',
  recommend_media: 'popcorn',
  content: 'notepad',
  habits: 'notepad',
  task_steps: 'notepad',
  desktop: 'remote',
  computer: 'remote',
  pc_control: 'remote',
  get_system_info: 'wrench',
  app_update: 'wrench',
  needs: 'mug',
  match_effect: 'wand',
  delegate: 'megaphone',
  clear_history: 'duster',
  export_data: 'box',
  speak: 'microphone',
}

export function activityObjectFor(tool: string | undefined): ActivityObject | null {
  return tool && Object.hasOwn(TOOL_OBJECTS, tool) ? TOOL_OBJECTS[tool] : null
}
