import type { ScreenBurstId } from '../../../lib/screen-burst'
import { createGlass } from './burst-glass'
import { createKiss } from './burst-kiss'
import type { Burst, BurstOrigin } from './burst-kit'
import { createEnergy, createFire, createLightning } from './burst-light'
import { createShower } from './burst-shower'
import { createSplatter } from './burst-splatter'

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
}

export function createBurst(id: ScreenBurstId, origin: BurstOrigin): Burst {
  return BURSTS[id](origin)
}
