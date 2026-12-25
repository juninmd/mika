import type * as THREE from 'three'
import { type SpringState, springTo } from './damped-spring'

/** The camera's step back is eased over about half a second. */
const OMEGA = 7

/**
 * The full-body shot stops at the top of her hair. For an emote that needs air above (umbrella, storm,
 * balloons) the camera steps back and up, keeping the floor where it was, and returns afterwards.
 */
export class CameraHeadroom {
  private readonly room: SpringState = { value: 0, velocity: 0 }
  private applied = 0

  /** `metres` of air wanted above the framed body. */
  apply(camera: THREE.PerspectiveCamera, metres: number, dt: number): void {
    springTo(this.room, metres, OMEGA, dt)
    if (metres === 0 && Math.abs(this.room.value) < 1e-4) this.room.value = 0
    const step = this.room.value - this.applied
    if (step === 0) return
    this.applied = this.room.value
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    camera.position.y += step / 2
    camera.position.z += step / (2 * tan)
  }

  /** The shot was framed again from scratch: whatever was applied is gone with it. */
  reset(): void {
    this.applied = 0
  }
}
