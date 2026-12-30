import type { SelfieScene } from './scene-kit'
import { INDOORS } from './scenes-indoors'
import { NIGHTS } from './scenes-night'
import { OUTDOORS } from './scenes-outdoors'
import { OUTINGS } from './scenes-outings'

/** Every place she can be photographed in. Rust offers the same ids to the model (`selfie/tool.rs`). */
export const SELFIE_SCENES: Readonly<Record<string, SelfieScene>> = {
  ...INDOORS,
  ...OUTINGS,
  ...OUTDOORS,
  ...NIGHTS,
}
