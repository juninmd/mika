import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type SpringState, springTo } from './damped-spring'
import { buildTrucoCard } from './vrm-truco-card'

/**
 * The truco hand: while a match is open she holds a fan of as many cards as she still has, backs to the
 * player. It lasts the whole match, so it is a held layer over whatever the body does, not an action.
 */
const HAND_SIZE = 3
const FAN_STEP = 0.3
/** Cards turn around a point below their bottom edge, where the fingers pinch them. */
const PIVOT_TO_CENTER = 0.062
const LAYER = 0.0016
/** Raising the hand reads as deliberate; yielding to a gesture has to be quicker than the gesture. */
const RAISE_OMEGA = 4.5
const YIELD_OMEGA = 9
const FAN_OMEGA = 11
/** Every few seconds she looks down at her cards, then back at the player. */
const PEEK_RATE = 0.75
const PEEK = { pitch: 0.2, yaw: 0.2 }

// Her own frame: +X to her left, +Y up, +Z forward. The arm is described by where each part points.
const UPPER_ARM = new THREE.Vector3(0.3, -0.92, 0.22).normalize()
const FOREARM = new THREE.Vector3(-0.02, 0.6, 0.8).normalize()
const FINGERS = new THREE.Vector3(-0.5, 0.84, 0.2).normalize()
/** The palm faces her, so the player only ever sees the backs of the cards. */
const PALM = new THREE.Vector3(-0.25, -0.05, -0.96).normalize()
const FAN_LEAN = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0.1, 0.1))

/** At rest a left arm bone runs along +X with the palm toward -Y: `along` and `back` replace those two. */
function boneFrame(along: THREE.Vector3, back: THREE.Vector3): THREE.Quaternion {
  const y = back.clone().addScaledVector(along, -back.dot(along)).normalize()
  const z = new THREE.Vector3().crossVectors(along, y)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, y, z))
}

const elbowAxis = new THREE.Vector3().crossVectors(FOREARM, UPPER_ARM).normalize()
const upperArm = boneFrame(UPPER_ARM, elbowAxis)
// Half of the wrist's turn happens in the forearm, as it does in a real one.
const forearm = boneFrame(FOREARM, elbowAxis.clone().sub(PALM))
const hand = boneFrame(FINGERS, PALM.clone().negate())
const inside = (parent: THREE.Quaternion, child: THREE.Quaternion) => parent.clone().invert().multiply(child)

const FINGER_CURL = { Index: 0.42, Middle: 0.5, Ring: 0.58, Little: 0.66 } as const
const JOINT_FLEX = { Proximal: 1.1, Intermediate: 1.3, Distal: 0.6 } as const

function holdingPose(): Map<VRMHumanBoneName, THREE.Quaternion> {
  const bend = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
  const pose = new Map<VRMHumanBoneName, THREE.Quaternion>([
    ['leftUpperArm', upperArm],
    ['leftLowerArm', inside(upperArm, forearm)],
    ['leftHand', inside(forearm, hand)],
    ['leftThumbMetacarpal', bend(0, 0.45, -0.55)],
    ['leftThumbProximal', bend(0, 0.45, -0.25)],
    ['leftThumbDistal', bend(0, 0.35, 0)],
  ])
  for (const [finger, curl] of Object.entries(FINGER_CURL)) {
    for (const [joint, flex] of Object.entries(JOINT_FLEX)) {
      pose.set(`left${finger}${joint}` as VRMHumanBoneName, bend(0, 0, -curl * flex))
    }
  }
  return pose
}

/** Between the thumb and the fingers, in hand space, as shares of the palm: skins have different hands. */
const GRIP_OFFSET = new THREE.Vector3(1.12, -0.52, 0.22)
const GRIP_TURN = inside(hand, FAN_LEAN)

interface FanCard {
  pivot: THREE.Group
  size: SpringState
  angle: SpringState
}

const wrist = new THREE.Vector3()
const turn = new THREE.Quaternion()

export class VrmTrucoHand {
  private vrm?: VRM
  private readonly pose = holdingPose()
  private readonly fan = new THREE.Group()
  private cards: FanCard[] = []
  private palm = 0
  private readonly raise: SpringState = { value: 0, velocity: 0 }
  private count = 0
  private clock = 0

  constructor(private readonly scene: THREE.Scene) {
    this.fan.visible = false
  }

  attach(vrm: VRM): void {
    this.vrm = vrm
    this.palm = vrm.humanoid?.getNormalizedBoneNode('leftMiddleProximal')?.position.length() ?? 0
  }

  /** Cards she holds now; 0 lowers the arm. */
  setCount(count: number): void {
    this.count = Math.min(HAND_SIZE, Math.max(0, Math.floor(count)))
    if (this.count > 0 && this.cards.length === 0) this.build()
  }

  get holding(): boolean {
    return this.count > 0
  }

  /** On the first match only: most sessions never open the table. */
  private build(): void {
    this.cards = Array.from({ length: HAND_SIZE }, (_, index) => {
      const pivot = new THREE.Group()
      const card = buildTrucoCard()
      card.position.set(0, PIVOT_TO_CENTER, index * LAYER)
      pivot.add(card)
      this.fan.add(pivot)
      return { pivot, size: { value: 0, velocity: 0 }, angle: { value: 0, velocity: 0 } }
    })
    this.scene.add(this.fan)
  }

  /** Cards on screen now. */
  get shown(): number {
    return this.fan.visible ? this.cards.filter((card) => card.pivot.visible).length : 0
  }

  /**
   * Call after the body pose is written and before `vrm.update()`. `gesturing` is a move that needs
   * the arm: the cards go away for it and come back when it ends.
   */
  hold(dt: number, gesturing: boolean): void {
    const up = this.holding && !gesturing
    const weight = springTo(this.raise, up ? 1 : 0, up ? RAISE_OMEGA : YIELD_OMEGA, dt)
    this.clock = this.holding ? this.clock + dt : 0
    this.spread(dt)
    const humanoid = this.vrm?.humanoid
    if (!humanoid || weight < 0.001) return
    for (const [bone, target] of this.pose) humanoid.getNormalizedBoneNode(bone)?.quaternion.slerp(target, weight)
    const head = humanoid.getNormalizedBoneNode('head')
    if (!head) return
    const peek = Math.max(0, Math.sin(this.clock * PEEK_RATE)) ** 6 * weight
    head.rotation.x += peek * PEEK.pitch
    head.rotation.y += peek * PEEK.yaw
  }

  /** Call after `vrm.update()`, so the hand's world transform is current. */
  update(): void {
    const bone = this.vrm?.humanoid?.getNormalizedBoneNode('leftHand')
    const size = THREE.MathUtils.smoothstep(this.raise.value, 0.35, 0.85)
    this.fan.visible = Boolean(bone) && size > 0.01
    if (!bone || !this.fan.visible) return
    bone.getWorldPosition(wrist)
    bone.getWorldQuaternion(turn)
    this.fan.position.copy(GRIP_OFFSET).multiplyScalar(this.palm).applyQuaternion(turn).add(wrist)
    this.fan.quaternion.copy(turn).multiply(GRIP_TURN)
    this.fan.scale.setScalar(size)
  }

  /** A played card shrinks out of the fan and the others close the gap. */
  private spread(dt: number): void {
    this.cards.forEach((card, index) => {
      const held = index < this.count
      const size = springTo(card.size, held ? 1 : 0, FAN_OMEGA, dt)
      const slot = ((Math.max(1, this.count) - 1) / 2 - index) * FAN_STEP
      card.pivot.rotation.z = springTo(card.angle, held ? slot : card.angle.value, FAN_OMEGA, dt)
      card.pivot.visible = size > 0.02
      card.pivot.scale.setScalar(Math.max(0.001, size))
    })
  }

  dispose(): void {
    this.scene.remove(this.fan)
    this.fan.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      node.material.map?.dispose()
      node.material.dispose()
    })
  }
}
