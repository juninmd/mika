import * as THREE from 'three'
import { easePose } from '../vrm-keyframes'
import { HeldProp } from './held-prop'
import { presence } from './prop-kit'
import type { PropRig } from './prop-rig'
import type { PropClock, ThrowSpec } from './prop-types'

const target = new THREE.Vector3()
const bounds = new THREE.Box3()
const extent = new THREE.Vector3()

/** In her hand until the release, then across the room and onto the lens. */
export class ThrownProp {
  private readonly prop: HeldProp
  private readonly from = new THREE.Vector3()
  /** Radius the camera sees at scale 1. */
  private readonly reach: number
  private readonly attitude = new THREE.Quaternion()
  private flying = false

  constructor(
    scene: THREE.Scene,
    private readonly spec: ThrowSpec,
    private readonly hitAt: number,
    /** Where on the window it lands (0..1 from the top left). */
    private readonly landing: { x: number; y: number },
  ) {
    this.prop = new HeldProp(scene, spec)
    this.reach = Math.max(0.01, bounds.setFromObject(this.prop.root).getSize(extent).y / 2)
  }

  update(rig: PropRig, camera: THREE.PerspectiveCamera, clock: PropClock): void {
    const { progress } = clock
    const { root } = this.prop
    if (progress < this.spec.release) {
      this.prop.place(rig, presence(progress, this.spec.from, 2), clock)
      return
    }
    if (progress >= this.hitAt) {
      root.visible = false
      return
    }
    // The last held frame is the start of the flight: it never jumps out of the hand.
    if (!this.flying) {
      this.flying = true
      if (!root.visible) this.prop.place(rig, 1, clock)
      this.from.copy(root.position)
      if (this.spec.steady) this.attitude.copy(root.quaternion)
    }
    this.fly(camera, clock, (progress - this.spec.release) / (this.hitAt - this.spec.release))
  }

  private fly(camera: THREE.PerspectiveCamera, clock: PropClock, t: number): void {
    const { root } = this.prop
    const { arrives, arc = 0.08, spin = [9, 5, 0], loop = 0, animate } = this.spec
    // Ends just past the near plane: any closer and the camera would cut it out of the picture.
    const depth = camera.near * 1.06
    const halfHeight = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    target.set((this.landing.x * 2 - 1) * halfHeight * camera.aspect, (1 - this.landing.y * 2) * halfHeight, -depth)
    camera.localToWorld(target)
    root.visible = true
    root.position.lerpVectors(this.from, target, t)
    const turn = easePose(t) * Math.PI * 2
    root.position.y += Math.sin(t * Math.PI) * arc + (1 - Math.cos(turn)) * loop
    root.position.x += Math.sin(turn) * loop
    root.rotation.set(t * spin[0], t * spin[1], t * spin[2])
    root.quaternion.premultiply(this.attitude)
    root.scale.setScalar(1 + ((arrives * halfHeight) / this.reach - 1) * easePose(t) * t)
    animate?.(root, clock)
  }

  dispose(): void {
    this.prop.dispose()
  }
}
