/** Slides the desk and laptop in front of her while she codes, sized to the body and clothes she has on. */
import * as THREE from 'three'
import { VrmCodeScreen } from './vrm-code-screen'
import { BADGE, buildCodingDesk, type CodingDeskModel } from './vrm-coding-desk-model'
import type { VrmDeskWork } from './vrm-desk-work'
import { easePose } from './vrm-keyframes'

/** Where it comes from (m, ahead of its place). */
const SLIDE_FROM = 0.5
/** Share of the slide spent growing out of nothing, as every other prop does. */
const POP = 0.4
/** Slow breathing of the lid's light while the agent waits for an answer (rad/s). */
const PULSE = 4

export class VrmCodingDesk {
  private readonly root = new THREE.Group()
  private readonly model: CodingDeskModel = buildCodingDesk()
  private readonly code = new VrmCodeScreen(this.model.screen.material)

  constructor(scene: THREE.Scene) {
    this.root.name = 'CodingDesk'
    this.root.visible = false
    this.root.add(this.model.legs, this.model.top)
    scene.add(this.root)
  }

  update(elapsed: number, { deskIn, keys, waiting }: VrmDeskWork): void {
    this.root.visible = deskIn > 0
    if (!this.root.visible) return
    this.root.position.set(keys.x, 0, keys.z + SLIDE_FROM * (1 - deskIn))
    this.root.scale.setScalar(Math.max(0.001, easePose(deskIn / POP)))
    this.model.top.position.y = keys.y
    this.model.legs.scale.y = Math.max(0.05, keys.y - 0.02)
    // The code stops with her hands: the agent is not writing anything either.
    if (!waiting) this.code.update(elapsed)
    this.model.badge.color.copy(waiting ? BADGE.waiting : BADGE.working)
    if (waiting) this.model.badge.color.multiplyScalar(0.7 + 0.3 * Math.cos(elapsed * PULSE))
  }

  /** Whether the ray meets the laptop on screen. */
  laptopUnder(ray: THREE.Raycaster): boolean {
    return this.root.visible && ray.intersectObject(this.model.grab).length > 0
  }

  dispose(): void {
    this.root.parent?.remove(this.root)
    this.root.traverse((child) => {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      mesh.material.dispose()
    })
    this.code.dispose()
  }
}
