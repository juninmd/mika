/** Rolls the gaming chair in under her when she sits down, and away again once she is up. */
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { VrmActionClock } from './vrm-action-clock'
import { buildGamingChair, disposeGamingChair, type GamingChairModel } from './vrm-gaming-chair-model'
import { easePose } from './vrm-keyframes'
import { SEAT_BACK, SEAT_DROP } from './vrm-pose'

/** She lands about 2.4 s into the action: the chair is there well before. */
const ROLL_IN_SEC = 1.1
const ROLL_OUT_SEC = 0.9
/** Where it comes from (m, behind its place) and how far it is turned (rad) as it arrives. */
const ROLL_FROM = 0.7
const ROLL_TURN = 1.1
/** Share of the ride spent growing out of nothing, as every other prop does. */
const POP = 0.3
/** From the thigh bone down to what touches the cushion (m). */
const UNDER_THIGH = 0.09
/** The gas lift gives this much (m) as she lands. */
const GIVE = 0.022
/** Progress of `sitting` past which she is getting up and the chair may roll away. */
const LEAVES_AT = 0.75
/** Hips still this far down (share of the sit): the chair may not leave yet, whatever the action says. */
const STILL_SEATED = 0.45

export class VrmGamingChair {
  private model?: GamingChairModel
  /** 0 away … 1 under her. */
  private ride = 0
  private readonly place = new THREE.Vector3()

  constructor(private readonly scene: THREE.Scene) {}

  /**
   * Call with the model in its rest pose: the seat height is read from its own legs. A long skirt falls
   * over the seat on every side, so `longSkirt` gets a slimmer one that stays under it.
   */
  attach(vrm: VRM, longSkirt: boolean): void {
    this.dispose()
    const thigh = vrm.humanoid?.getNormalizedBoneNode('leftUpperLeg')
    if (!thigh) return
    vrm.scene.updateWorldMatrix(true, true)
    const { x, y, z } = vrm.scene.position
    this.place.set(x, y, z - SEAT_BACK)
    const hips = thigh.getWorldPosition(new THREE.Vector3()).y - y
    this.model = buildGamingChair(Math.max(0.2, hips - SEAT_DROP - UNDER_THIGH), longSkirt ? 0.29 : 0.42)
    this.model.root.visible = false
    this.scene.add(this.model.root)
  }

  /** `seated` is 0 standing … 1 on the seat; `wanted` calls the chair in without the sitting action. */
  update(dt: number, action: VrmActionClock, seated: number, wanted = false): void {
    const model = this.model
    if (!model) return
    const here = wanted || (action.isPlaying('sitting') && action.progress < LEAVES_AT) || seated > STILL_SEATED
    this.ride = Math.min(1, Math.max(0, this.ride + (here ? dt / ROLL_IN_SEC : -dt / ROLL_OUT_SEC)))
    model.root.visible = this.ride > 0
    if (model.root.visible) this.pose(model, seated)
  }

  private pose({ root, carried, seatHeight }: GamingChairModel, seated: number): void {
    const away = 1 - easePose(this.ride)
    root.position.copy(this.place)
    root.position.z -= ROLL_FROM * away
    root.rotation.y = ROLL_TURN * away
    root.scale.setScalar(Math.max(0.001, easePose(this.ride / POP)))
    carried.position.y = seatHeight + GIVE * (1 - easePose((seated - 0.85) / 0.15))
  }

  dispose(): void {
    if (this.model) disposeGamingChair(this.model)
    this.model = undefined
    this.ride = 0
  }
}
