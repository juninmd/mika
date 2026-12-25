import * as THREE from 'three'

/** One soft part of a headpiece: it leans on its own pivot when the head moves. */
export interface SwayJoint {
  node: THREE.Object3D
  /** Radians per g of sideways push. */
  limp: number
  /** How fast it swings (rad/s): long and heavy is slow. */
  pace: number
}

const GRAVITY = 9.81
/** Underdamped on purpose: felt and feathers overshoot once or twice. */
const DAMPING = 0.24
const MAX_LEAN = 0.6
const MAX_PUSH = 2.2
const STEP = 1 / 120

interface Swing {
  joint: SwayJoint
  rest: THREE.Quaternion
  lean: THREE.Vector2
  speed: THREE.Vector2
}

const here = new THREE.Vector3()
const pace = new THREE.Vector3()
const push = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const euler = new THREE.Euler()
const clamp = THREE.MathUtils.clamp

/** Pom-poms, ears and feathers: driven by what the head does (tilt, jumps, turns), never by a clock. */
export class HeadSway {
  private readonly swings: Swing[]
  private readonly before = new THREE.Vector3()
  private readonly speed = new THREE.Vector3()
  private started = false

  constructor(joints: readonly SwayJoint[]) {
    this.swings = joints.map((joint) => ({
      joint,
      rest: joint.node.quaternion.clone(),
      lean: new THREE.Vector2(),
      speed: new THREE.Vector2(),
    }))
  }

  /** `root` already sits where the head is this frame. */
  update(root: THREE.Object3D, dt: number): void {
    if (dt <= 0 || this.swings.length === 0) return
    this.pushInto(push, root, dt)
    for (const swing of this.swings) {
      this.swingBy(swing, dt)
      lean.setFromEuler(euler.set(swing.lean.y, 0, -swing.lean.x))
      swing.joint.node.quaternion.copy(swing.rest).premultiply(lean)
    }
  }

  /** Sideways pull felt by the headpiece, in g, on its own axes: the tilt of the head plus its inertia. */
  private pushInto(out: THREE.Vector3, root: THREE.Object3D, dt: number): void {
    root.getWorldPosition(here)
    if (!this.started) this.before.copy(here)
    this.started = true
    pace.subVectors(here, this.before).divideScalar(dt)
    out.subVectors(this.speed, pace).divideScalar(dt)
    this.before.copy(here)
    this.speed.copy(pace)
    out.y -= GRAVITY
    out.applyQuaternion(root.getWorldQuaternion(turn).invert()).divideScalar(GRAVITY)
    out.set(clamp(out.x, -MAX_PUSH, MAX_PUSH), 0, clamp(out.z, -MAX_PUSH, MAX_PUSH))
  }

  private swingBy({ joint, lean: at, speed }: Swing, dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / STEP))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      speed.x += (joint.pace ** 2 * (push.x * joint.limp - at.x) - 2 * DAMPING * joint.pace * speed.x) * h
      speed.y += (joint.pace ** 2 * (push.z * joint.limp - at.y) - 2 * DAMPING * joint.pace * speed.y) * h
      at.x = clamp(at.x + speed.x * h, -MAX_LEAN, MAX_LEAN)
      at.y = clamp(at.y + speed.y * h, -MAX_LEAN, MAX_LEAN)
    }
  }
}
