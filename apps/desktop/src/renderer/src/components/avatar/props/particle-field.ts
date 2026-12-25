import * as THREE from 'three'
import { type SpriteId, spriteTexture } from './particle-sprites'
import { LIGHT } from './prop-kit'
import type { Vec } from './prop-types'

type Range = readonly [number, number]

export interface ParticleSpec {
  sprite: SpriteId
  colors: readonly string[]
  /** Born all at once when the emitter opens, and per second while it stays open. */
  burst?: number
  rate?: number
  /** Half extents (m) of the box they are born in. */
  spread?: Vec
  /** Nothing is born closer than this (m, on the floor plane) to the origin. */
  clear?: number
  velocity: Vec
  /** Random part of the velocity, per axis (m/s). */
  jitter: Vec
  gravity?: number
  /** Share of the speed lost per second. */
  drag?: number
  life: Range
  size: Range
  /** Width over height. */
  aspect?: number
  spin?: number
  sway?: number
  glow?: boolean
}

export const PARTICLE_CAPACITY = 220

const plane = new THREE.Object3D()
const roll = new THREE.Quaternion()
const FORWARD = new THREE.Vector3(0, 0, 1)
const tint = new THREE.Color()

/** One pool of billboards per emitter: spawning and stepping allocate nothing. */
export class ParticleField {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly px = new Float32Array(PARTICLE_CAPACITY)
  private readonly py = new Float32Array(PARTICLE_CAPACITY)
  private readonly pz = new Float32Array(PARTICLE_CAPACITY)
  private readonly vx = new Float32Array(PARTICLE_CAPACITY)
  private readonly vy = new Float32Array(PARTICLE_CAPACITY)
  private readonly vz = new Float32Array(PARTICLE_CAPACITY)
  private readonly age = new Float32Array(PARTICLE_CAPACITY).fill(Number.POSITIVE_INFINITY)
  private readonly life = new Float32Array(PARTICLE_CAPACITY).fill(1)
  private readonly size = new Float32Array(PARTICLE_CAPACITY)
  private readonly turn = new Float32Array(PARTICLE_CAPACITY)
  private readonly phase = new Float32Array(PARTICLE_CAPACITY)
  private next = 0
  private owed = 0
  alive = 0

  constructor(
    private readonly spec: ParticleSpec,
    private readonly rand: () => number = Math.random,
    texture: THREE.Texture | null = spriteTexture(spec.sprite),
  ) {
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      ...LIGHT,
      ...(spec.glow ? {} : { blending: THREE.NormalBlending }),
    })
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(spec.aspect ?? 1, 1), material, PARTICLE_CAPACITY)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
  }

  private within([min, max]: Range): number {
    return min + this.rand() * (max - min)
  }

  private spread(half: number): number {
    return (this.rand() * 2 - 1) * half
  }

  spawn(count: number, origin: THREE.Vector3): void {
    for (let n = 0; n < count; n++) this.birth(origin)
  }

  /** The emitter is open: `rate` particles per second, carried over between frames. */
  pour(dt: number, origin: THREE.Vector3, share = 1): void {
    this.owed += (this.spec.rate ?? 0) * share * dt
    const due = Math.floor(this.owed)
    this.owed -= due
    this.spawn(due, origin)
  }

  private birth(origin: THREE.Vector3): void {
    const { spread = [0, 0, 0], clear = 0, velocity, jitter, colors, life, size } = this.spec
    const i = this.next
    this.next = (this.next + 1) % PARTICLE_CAPACITY
    let dx = this.spread(spread[0])
    const dz = this.spread(spread[2])
    if (clear > 0 && Math.hypot(dx, dz) < clear) dx = Math.sign(dx || 1) * (clear + this.rand() * (spread[0] - clear))
    this.px[i] = origin.x + dx
    this.py[i] = origin.y + this.spread(spread[1])
    this.pz[i] = origin.z + dz
    this.vx[i] = velocity[0] + this.spread(jitter[0])
    this.vy[i] = velocity[1] + this.spread(jitter[1])
    this.vz[i] = velocity[2] + this.spread(jitter[2])
    this.age[i] = 0
    this.life[i] = this.within(life)
    this.size[i] = this.within(size)
    this.phase[i] = this.rand() * Math.PI * 2
    this.turn[i] = this.spec.spin ? this.phase[i] : 0
    this.mesh.setColorAt(i, tint.set(colors[Math.floor(this.rand() * colors.length)] ?? colors[0]))
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  step(dt: number, camera: THREE.Quaternion): void {
    this.alive = 0
    for (let i = 0; i < PARTICLE_CAPACITY; i++) this.move(i, dt, camera)
    this.mesh.count = this.alive > 0 ? PARTICLE_CAPACITY : 0
    this.mesh.instanceMatrix.needsUpdate = true
  }

  private move(i: number, dt: number, camera: THREE.Quaternion): void {
    const { gravity = 0, drag = 0, spin = 0, sway = 0 } = this.spec
    this.age[i] += dt
    const t = this.age[i] / this.life[i]
    if (t >= 1) {
      plane.scale.setScalar(0)
      plane.updateMatrix()
      this.mesh.setMatrixAt(i, plane.matrix)
      return
    }
    this.alive++
    const keep = Math.max(0, 1 - drag * dt)
    this.vx[i] *= keep
    this.vy[i] = this.vy[i] * keep - gravity * dt
    this.vz[i] *= keep
    this.px[i] += (this.vx[i] + Math.sin(this.phase[i] + this.age[i] * 3) * sway) * dt
    this.py[i] += this.vy[i] * dt
    this.pz[i] += this.vz[i] * dt
    this.turn[i] += spin * dt * (i % 2 ? 1 : -1)
    plane.position.set(this.px[i], this.py[i], this.pz[i])
    plane.quaternion.copy(camera).multiply(roll.setFromAxisAngle(FORWARD, this.turn[i]))
    // Pops in fast, then shrinks away over the last third: the pool has no per-particle opacity.
    plane.scale.setScalar(this.size[i] * Math.min(1, t * 8) * Math.min(1, (1 - t) * 3))
    plane.updateMatrix()
    this.mesh.setMatrixAt(i, plane.matrix)
  }

  dispose(): void {
    this.mesh.parent?.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
