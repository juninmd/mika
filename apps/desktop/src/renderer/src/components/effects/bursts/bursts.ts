import type { ScreenBurstId } from '../../../lib/screen-burst'
import { createDrift } from './burst-drift'
import { createGlass } from './burst-glass'
import { createKiss } from './burst-kiss'
import type { Burst, BurstOrigin } from './burst-kit'
import { createEnergy, createFire, createLightning } from './burst-light'
import { createShower } from './burst-shower'
import { createSplatter } from './burst-splatter'
import { createFizz, createJuggle, createRain, createToast } from './burst-tricks'

const BURSTS: Record<ScreenBurstId, (origin: BurstOrigin) => Burst> = {
  tomato: (origin) => createSplatter('tomato', origin),
  cream: (origin) => createSplatter('cream', origin),
  snow: (origin) => createSplatter('snow', origin),
  water: (origin) => createSplatter('water', origin),
  paint: (origin) => createSplatter('paint', origin),
  glass: createGlass,
  energy: createEnergy,
  fire: createFire,
  lightning: createLightning,
  kiss: createKiss,
  cards: (origin) => createShower('cards', origin),
  confetti: (origin) => createShower('confetti', origin),
  hearts: (origin) => createShower('hearts', origin),
  sparkle: (origin) => createShower('sparkle', origin),
  petals: (origin) => createShower('petals', origin),
  coins: (origin) => createShower('coins', origin),
  bubbles: (origin) => createDrift('bubbles', origin),
  balloons: (origin) => createDrift('balloons', origin),
  rain: createRain,
  notes: (origin) => createDrift('notes', origin),
  'level-up': (origin) => createDrift('level-up', origin),
  juggle: createJuggle,
  toast: createToast,
  fizz: createFizz,
}

export function createBurst(id: ScreenBurstId, origin: BurstOrigin): Burst {
  return BURSTS[id](origin)
}
