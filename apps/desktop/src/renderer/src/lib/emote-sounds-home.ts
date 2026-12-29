import type { SoundCue } from './emote-sounds'
import { each } from './emote-sounds-daily'

export type HomeSound =
  | 'teeth'
  | 'gust'
  | 'umbrella-snap'
  | 'snow-pat'
  | 'birds'
  | 'yawn'
  | 'snore'
  | 'thud'
  | 'pencil'
  | 'idea'
  | 'fridge-open'
  | 'fridge-shut'

/** The weather and the hours of the day. The pours and the gulps are the ones of the other drinks. */
export const HOME_EMOTE_SOUNDS = {
  'feel-cold': [...each('teeth', 0.18, 0.4), ...each('puff', 0.58), ...each('teeth', 0.74)],
  'feel-hot': [...each('puff', 0.4), ...each('dryer', 0.5)],
  gale: [...each('gust', 0.06, 0.32), ...each('umbrella-snap', 0.475), ...each('gust', 0.6)],
  'snow-day': [...each('snow-pat', 0.22, 0.28, 0.34), ...each('pop', 0.42), ...each('snow-pat', 0.5, 0.6)],
  'wake-up': [...each('birds', 0.4), ...each('yawn', 0.42), ...each('shimmer', 0.72)],
  nap: [...each('snore', 0.28), ...each('thud', 0.44), ...each('snore', 0.66)],
  bedtime: [...each('yawn', 0.16), ...each('rustle', 0.32), ...each('snore', 0.52, 0.72)],
  'water-glass': [...each('pour', 0.29), ...each('gulp', 0.575, 0.635), ...each('shimmer', 0.72)],
  study: [...each('pencil', 0.22, 0.34), ...each('idea', 0.63), ...each('pencil', 0.76)],
  'open-fridge': [...each('fridge-open', 0.28), ...each('shimmer', 0.6), ...each('fridge-shut', 0.785)],
} satisfies Record<string, readonly SoundCue[]>
