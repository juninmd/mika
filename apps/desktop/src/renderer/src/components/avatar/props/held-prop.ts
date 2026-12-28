import type * as THREE from 'three'
import { disposeTree } from './prop-kit'
import type { PropRig } from './prop-rig'
import type { PropClock, PropSpec } from './prop-types'

/** One object on her: built now, in the scene until disposed. */
export class HeldProp {
  readonly root: THREE.Object3D

  constructor(
    scene: THREE.Scene,
    private readonly spec: Pick<PropSpec, 'build' | 'anchor' | 'hold' | 'offset' | 'tilt' | 'animate'>,
  ) {
    this.root = spec.build()
    this.root.visible = false
    scene.add(this.root)
  }

  /** `scale` 0 hides it. Call after `vrm.update()`, so the hands are where the frame shows them. */
  place(rig: PropRig, scale: number, clock: PropClock): void {
    this.root.visible = scale > 0.01
    if (!this.root.visible) return
    const { anchor, hold, offset, tilt, animate } = this.spec
    rig.place(this.root, anchor, hold, offset, tilt)
    this.root.scale.setScalar(scale)
    animate?.(this.root, hold === 'across' ? { ...clock, span: rig.span } : clock)
    this.root.updateMatrixWorld(true)
  }

  dispose(): void {
    disposeTree(this.root)
  }
}
