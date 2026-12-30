import type { SoundCue } from './emote-sounds'

export type DailySound =
  | 'alarm'
  | 'shower-water'
  | 'scrub'
  | 'comb'
  | 'dryer'
  | 'vacuum'
  | 'spritz'
  | 'toaster-ding'
  | 'broom'
  | 'dishes'
  | 'steam'
  | 'squeak'
  | 'sizzle'
  | 'chop'
  | 'door-bell'
  | 'taps'
  | 'whistle'
  | 'brakes'
  | 'horn'
  | 'engine'
  | 'ringtone'
  | 'jet'
  | 'tummy-growl'
  | 'sneeze'
  | 'clank'
  | 'rope-pass'
  | 'brush'
  | 'meow'
  | 'purr'
  | 'needles'

export const each = (id: SoundCue['id'], ...moments: number[]): SoundCue[] => moments.map((at) => ({ at, id }))

/** When everyday life makes a noise: on the same clock as the poses and the props. */
export const DAILY_EMOTE_SOUNDS = {
  'alarm-clock': [...each('alarm', 0.28), ...each('snap', 0.54)],
  shower: each('shower-water', 0.2),
  'brush-teeth': [...each('scrub', 0.3, 0.52), ...each('shimmer', 0.72)],
  'comb-hair': [...each('comb', 0.32, 0.46, 0.6), ...each('shimmer', 0.74)],
  'hair-dryer': each('dryer', 0.24),
  lipstick: [...each('snap', 0.12), ...each('shimmer', 0.72)],
  perfume: [...each('spritz', 0.35, 0.42, 0.57), ...each('shimmer', 0.72)],
  toaster: [...each('toaster-ding', 0.42), ...each('crunch', 0.68)],
  sweep: each('broom', 0.3),
  vacuum: each('vacuum', 0.22),
  'wash-dishes': [...each('dishes', 0.28), ...each('squeak', 0.6)],
  ironing: each('steam', 0.34, 0.46, 0.58, 0.7),
  'hang-laundry': [...each('rustle', 0.24), ...each('snap', 0.54)],
  'clean-window': [...each('spritz', 0.31, 0.37), ...each('squeak', 0.48, 0.62), ...each('shimmer', 0.74)],
  pancake: [...each('sizzle', 0.16), ...each('whoosh', 0.41), ...each('sizzle', 0.59)],
  'chop-veggies': each('chop', 0.315, 0.385, 0.455, 0.525, 0.595, 0.665),
  'order-delivery': [...each('taps', 0.24), ...each('door-bell', 0.4), ...each('puff', 0.68)],
  'hail-taxi': [...each('whistle', 0.47), ...each('brakes', 0.52), ...each('horn', 0.68)],
  'drive-car': [...each('engine', 0.08, 0.42), ...each('horn', 0.72)],
  'bus-ride': [...each('engine', 0.08), ...each('brakes', 0.49), ...each('horn', 0.7)],
  'shopping-bags': [...each('rustle', 0.2), ...each('whoosh', 0.44), ...each('shimmer', 0.6)],
  selfie: each('snap', 0.36, 0.55, 0.74),
  'phone-call': each('ringtone', 0.05, 0.21),
  'fighter-jet': [...each('beep', 0.2), ...each('jet', 0.38, 0.55)],
  'tummy-ache': each('tummy-growl', 0.29, 0.51),
  // The gasp comes first in the recipe: the sneeze is heard 0.42 s in.
  sneeze: [...each('sneeze', 0.42), ...each('rustle', 0.68)],
  'drink-water': [...each('gulp', 0.41, 0.49), ...each('shimmer', 0.66)],
  dumbbells: each('clank', 0.3, 0.42, 0.52, 0.66),
  // One for each time the rope goes under her feet.
  'jump-rope': each('rope-pass', 0.42, 0.482, 0.538, 0.593, 0.655),
  painting: [...each('brush', 0.28, 0.4, 0.52), ...each('shimmer', 0.7)],
  'pet-cat': [...each('meow', 0.12), ...each('purr', 0.3, 0.62)],
  knitting: [...each('needles', 0.2), ...each('shimmer', 0.68)],
} satisfies Record<string, readonly SoundCue[]>
