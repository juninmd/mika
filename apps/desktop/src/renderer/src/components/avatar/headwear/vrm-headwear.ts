import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { FestiveDate } from '../../../lib/festive-calendar'
import { disposeTree } from '../props/prop-kit'
import { type HeadFit, measureHead } from './head-fit'
import { HeadSway } from './head-sway'
import type { Headpiece } from './headpiece'
import { buildBunnyEars, buildCarnivalPlumes, buildCatHeadset, buildHeartBand } from './headpiece-bands'
import { buildPartyHat, buildSantaHat, buildStrawHat, buildWitchHat } from './headpiece-hats'

const HEADPIECES: Record<FestiveDate, () => Headpiece> = {
  christmas: buildSantaHat,
  'new-year': buildPartyHat,
  carnival: buildCarnivalPlumes,
  easter: buildBunnyEars,
  'geek-pride': buildCatHeadset,
  valentines: buildHeartBand,
  'festa-junina': buildStrawHat,
  halloween: buildWitchHat,
}

/** Seconds to pop on; coming off is quicker. */
const ON_SECONDS = 0.32
const OFF_SECONDS = 0.16

interface Worn {
  date: FestiveDate
  root: THREE.Object3D
  covers: RegExp
  sway: HeadSway
  /** 0 off, 1 on. */
  size: number
}

const settle = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2

/** What she wears on her head for a date: put on by the calendar, or for the length of that date's emotes. */
export class VrmHeadwear {
  private vrm: VRM | null = null
  private head: THREE.Object3D | null = null
  private fit: HeadFit | null = null
  private wanted: FestiveDate | null = null
  private worn: Worn | null = null
  private readonly ownPieces: THREE.Object3D[] = []

  constructor(private readonly scene: THREE.Scene) {}

  attach(vrm: VRM): void {
    this.takeOff()
    this.vrm = vrm
    this.head = vrm.humanoid?.getNormalizedBoneNode('head') ?? null
    this.fit = null
  }

  /** The piece that belongs to the day. */
  dress(date: FestiveDate | null): void {
    this.wanted = date
    // Already on when the stage opens: only a change in front of the viewer is animated.
    this.follow(date, Number.POSITIVE_INFINITY)
    if (this.worn) this.place(this.worn)
  }

  /** The object on her head, for whoever frames her. */
  get object(): THREE.Object3D | null {
    return this.worn?.root ?? null
  }

  /** Call after `vrm.update()`; `cue` is the date of the running emote, if it has one. */
  update(dt: number, cue: FestiveDate | null): void {
    this.follow(cue ?? this.wanted, dt)
    if (!this.worn) return
    this.place(this.worn)
    this.worn.sway.update(this.worn.root, dt)
  }

  private follow(target: FestiveDate | null, dt: number): void {
    const worn = this.worn
    if (worn && worn.date !== target) {
      worn.size -= dt / OFF_SECONDS
      if (worn.size > 0) return
      this.takeOff()
    }
    if (target && !this.worn) this.putOn(target)
    if (this.worn?.date === target && this.worn) this.worn.size = Math.min(1, this.worn.size + dt / ON_SECONDS)
  }

  private putOn(date: FestiveDate): void {
    const head = this.vrm?.humanoid?.getRawBoneNode('head')
    if (!this.vrm || !this.head || !head) return
    this.fit ??= measureHead(this.vrm.scene, head, this.head)
    const { root: piece, joints, covers } = HEADPIECES[date]()
    piece.position.copy(this.fit.position)
    piece.scale.copy(this.fit.scale)
    const root = new THREE.Group().add(piece)
    this.scene.add(root)
    this.worn = { date, root, covers, sway: new HeadSway(joints), size: 0 }
    this.coverOwnPieces(covers)
    this.place(this.worn)
  }

  private place({ root, size }: Worn): void {
    if (!this.head) return
    this.head.updateWorldMatrix(true, false)
    this.head.matrixWorld.decompose(root.position, root.quaternion, root.scale)
    root.visible = size > 0.01
    root.scale.multiplyScalar(Math.max(0.01, settle(size)))
    root.updateMatrixWorld(true)
  }

  private coverOwnPieces(covers: RegExp): void {
    this.vrm?.scene.traverseVisible((object) => {
      if (covers.test(object.name)) this.ownPieces.push(object)
    })
    for (const piece of this.ownPieces) piece.visible = false
  }

  /** She changed clothes: whatever the new outfit shows on her head goes under the hat again. */
  outfitChanged(): void {
    this.ownPieces.length = 0
    if (this.worn) this.coverOwnPieces(this.worn.covers)
  }

  private takeOff(): void {
    if (!this.worn) return
    disposeTree(this.worn.root)
    this.worn = null
    for (const piece of this.ownPieces) piece.visible = true
    this.ownPieces.length = 0
  }

  dispose(): void {
    this.takeOff()
    this.vrm = null
  }
}
