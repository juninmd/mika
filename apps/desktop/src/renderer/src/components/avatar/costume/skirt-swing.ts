/** Inertia of the skirt: it opens in a turn, trails behind a step and swings back past the middle once. */
import * as THREE from 'three'
import type { Hang } from './ruffled-skirt'

const STEP = 1 / 120
/** Swing of the hem (rad/s) and how much of it each swing keeps. */
const PACE = 8.5
const DAMPING = 0.32
/** Metres at the hem per m/s² of her hips, and at most. */
const LIMP = 0.011
const MAX_LEAN = 0.09
/** Turning (rad/s) that opens it halfway. */
const HALF_OPEN = 3.4
const MAX_TWIST = 0.5

class Swing {
  value = 0
  private speed = 0
  toward(goal: number, limit: number, h: number): void {
    this.speed += (PACE ** 2 * (goal - this.value) - 2 * DAMPING * PACE * this.speed) * h
    this.value += this.speed * h
    if (Math.abs(this.value) <= limit) return
    this.value = Math.sign(this.value) * limit
    this.speed = 0
  }
}

const place = new THREE.Vector3()
const pull = new THREE.Vector3()
const front = new THREE.Vector3()
const turn = new THREE.Quaternion()

export class SkirtSwing {
  readonly hang: Hang = { flare: 0, twist: 0, leanX: 0, leanZ: 0, time: 0 }
  private readonly flare = new Swing()
  private readonly twist = new Swing()
  private readonly x = new Swing()
  private readonly z = new Swing()
  private readonly before = new THREE.Vector3()
  private readonly pace = new THREE.Vector3()
  private heading = 0
  private started = false

  /** `root` already sits on her hips; `gust` 0…1 throws the skirt open (it has just been put on). */
  update(root: THREE.Object3D, dt: number, gust = 0): Hang {
    if (!(dt > 0)) return this.hang
    root.matrixWorld.decompose(place, turn, pull)
    front.set(0, 0, 1).applyQuaternion(turn)
    const heading = Math.atan2(front.x, front.z)
    const turning = this.started ? shortest(heading - this.heading) / dt : 0
    this.feel(dt)
    this.heading = heading
    const open = Math.max(gust, turning ** 2 / (turning ** 2 + HALF_OPEN ** 2))
    const steps = Math.max(1, Math.ceil(dt / STEP))
    for (let i = 0; i < steps; i++) {
      const h = dt / steps
      this.flare.toward(open, 1.1, h)
      this.twist.toward(-turning * 0.055, MAX_TWIST, h)
      this.x.toward(pull.x * LIMP, MAX_LEAN, h)
      this.z.toward(pull.z * LIMP, MAX_LEAN, h)
    }
    this.hang.flare = Math.max(0, Math.min(1, this.flare.value))
    this.hang.twist = this.twist.value
    this.hang.leanX = this.x.value
    this.hang.leanZ = this.z.value
    this.hang.time += dt
    return this.hang
  }

  /** What pulls the hem, in her own axes: the opposite of how her hips speed up, plus the tilt of the pelvis. */
  private feel(dt: number): void {
    if (!this.started) this.before.copy(place)
    pull.subVectors(place, this.before).divideScalar(dt)
    this.before.copy(place)
    front.copy(pull)
    pull.subVectors(this.pace, front).divideScalar(dt)
    this.pace.copy(front)
    if (!this.started) pull.set(0, 0, 0)
    this.started = true
    pull.y = -9.81
    pull.applyQuaternion(turn.invert())
    pull.clampLength(0, 30)
  }
}

const shortest = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))
