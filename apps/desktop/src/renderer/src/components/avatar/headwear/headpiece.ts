import type * as THREE from 'three'
import type { SwayJoint } from './head-sway'

/** Something she wears on her head for a date, and which of its parts swing. */
export interface Headpiece {
  root: THREE.Object3D
  joints: readonly SwayJoint[]
  /** Meshes of the model that come off while it is on. */
  covers: RegExp
}

/** The maid's frill and band sit where any headband goes. */
const BAND_COVERS = /_Head(Frill|Band)$/
/** A hat also closes over the hair pins. */
export const HAT_COVERS = /_Head(Frill|Band)$|_Barrette/

export const headpiece = (
  root: THREE.Object3D,
  joints: readonly SwayJoint[],
  covers: RegExp = BAND_COVERS,
): Headpiece => ({ root, joints, covers })
