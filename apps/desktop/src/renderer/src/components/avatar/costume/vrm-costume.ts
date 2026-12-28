import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { FestiveDate } from '../../../lib/festive-calendar'
import { FX } from '../../../lib/fx-palette'
import { disposeTree, group, part, toon } from '../props/prop-kit'
import type { LapHeight } from '../vrm-look'
import { CheckedBlouse } from './checked-blouse'
import { RuffledSkirt } from './ruffled-skirt'
import { measureWaist, type Oval, SkirtLegs, WAIST } from './skirt-body'
import { SkirtSwing } from './skirt-swing'

/** Clothes the skirt goes in the place of, on every skin and outfit. */
const REPLACED =
  /^(Renewal_PleatedSkirt|Haru_(Cardigan|Skirt|Sash|Placket)|Outfit_Haikara_(Hakama|WaistTail)|Outfit_Maid_(Skirt|Petticoat|Apron|Bib|Frill|Strap|Waist))/
/** Hidden in the file, needed once the cardigan over them is gone. */
const UNDERNEATH = /^Outfit_Maid_(Sleeve|Cuff)/
/** The hem comes down to this much (m) above the knee bone. */
const ABOVE_KNEE = 0.005
/** Seconds the skirt takes to settle after it bursts open. */
const GUST_SEC = 0.5
const SKIRT_LAP: LapHeight = [0.118, 0.1]

/** Wide satin sash with a bow on her left, over the seam between blouse and skirt. */
function buildSash({ x, z, middle }: Oval): THREE.Group {
  const profile = [
    [1.0, -0.03],
    [1.06, -0.024],
    [1.075, 0],
    [1.06, 0.022],
    [1.0, 0.028],
  ].map(([out, y]) => new THREE.Vector2(out, y))
  const satin = new THREE.MeshToonMaterial({ color: new THREE.Color(FX.lemon), side: THREE.DoubleSide })
  const band = part(new THREE.LatheGeometry(profile, 56), satin)
  band.scale.set(x, 1, z)
  const loop = (side: number) => {
    const ring = part(new THREE.SphereGeometry(0.032, 22, 14), toon(FX.lemon), [side * 0.032, 0.004, 0])
    ring.scale.set(1.15, 0.72, 0.42)
    ring.rotation.z = side * 0.28
    return ring
  }
  const tail = (side: number) => {
    const ribbon = part(new THREE.BoxGeometry(0.026, 0.12, 0.005), toon(FX.gold), [side * 0.017, -0.064, -0.002])
    ribbon.rotation.set(-0.42, 0, side * 0.2)
    return ribbon
  }
  const knot = part(new THREE.SphereGeometry(0.0135, 18, 12), toon(FX.gold), [0, 0, 0.007])
  const bow = group(loop(1), loop(-1), tail(1), tail(-1), knot)
  const turn = 0.62
  bow.position.set(Math.sin(turn) * x * 1.12, 0, Math.cos(turn) * z * 1.12)
  bow.rotation.y = turn
  const sash = group(band, bow)
  sash.position.set(0, WAIST, middle)
  return sash
}

interface Worn {
  skirt: RuffledSkirt
  legs: SkirtLegs
  swing: SkirtSwing
  age: number
}

/** The whole outfit she changes into for a date; only the festa junina has one so far. */
export class VrmCostume {
  private vrm: VRM | null = null
  private hips: THREE.Object3D | null = null
  private waist: Oval | null = null
  private length = 0
  private worn: Worn | null = null
  private wanted: FestiveDate | null = null
  private readonly blouse = new CheckedBlouse()
  private readonly hidden: THREE.Object3D[] = []
  private readonly shown: THREE.Object3D[] = []
  private readonly toSkirt = new THREE.Matrix4()

  constructor(private readonly scene: THREE.Scene) {}

  /** Call while the model is still in the pose it was made in: her waist is measured on it. */
  attach(vrm: VRM): void {
    this.takeOff()
    this.vrm = vrm
    this.waist = null
    this.hips = vrm.humanoid?.getNormalizedBoneNode('hips') ?? null
    const knee = vrm.humanoid?.getNormalizedBoneNode('leftLowerLeg')
    if (!this.hips || !knee) return
    vrm.scene.updateMatrixWorld(true)
    const drop = this.hips.getWorldPosition(new THREE.Vector3()).y - knee.getWorldPosition(new THREE.Vector3()).y
    this.length = WAIST + drop - ABOVE_KNEE
  }

  /** What belongs to the day. */
  dress(date: FestiveDate | null): void {
    this.wanted = date
  }

  /** What her hands rest on when she sits, while the skirt is on. */
  get lap(): LapHeight | null {
    return this.worn ? SKIRT_LAP : null
  }

  /** Call after `vrm.update()`; `cue` is the date of the running emote, if it has one. */
  update(dt: number, cue: FestiveDate | null): void {
    const target = (cue ?? this.wanted) === 'festa-junina'
    if (target && !this.worn) this.putOn()
    if (!target && this.worn) this.takeOff()
    if (this.worn) this.drape(this.worn, dt)
  }

  private putOn(): void {
    if (!this.vrm || !this.hips) return
    this.swapClothes(this.vrm)
    this.waist ??= measureWaist(this.vrm.scene, this.restHips())
    const skirt = new RuffledSkirt(this.waist, this.length)
    skirt.root.add(buildSash(this.waist))
    skirt.root.matrixAutoUpdate = false
    this.scene.add(skirt.root)
    this.worn = { skirt, legs: new SkirtLegs(this.vrm), swing: new SkirtSwing(), age: 0 }
  }

  /** The hip bone as the model was made: skinned vertices are stored around it, whatever she is doing now. */
  private restHips(): THREE.Vector3 {
    const rest = this.vrm?.humanoid.normalizedRestPose.hips?.position
    return new THREE.Vector3(...(rest ?? [0, 0.9, 0]))
  }

  private swapClothes({ scene }: VRM): void {
    let cardigan = false
    scene.traverseVisible((object) => {
      if (REPLACED.test(object.name)) this.hidden.push(object)
      cardigan ||= object.name.startsWith('Haru_Cardigan')
    })
    for (const piece of this.hidden) piece.visible = false
    if (cardigan)
      scene.traverse((object) => {
        if (UNDERNEATH.test(object.name) && !object.visible) this.shown.push(object)
      })
    for (const piece of this.shown) piece.visible = true
    this.blouse.putOn(scene)
  }

  private drape(worn: Worn, dt: number): void {
    const { hips } = this
    if (!hips) return
    const { root } = worn.skirt
    hips.updateWorldMatrix(true, false)
    root.matrix.copy(hips.matrixWorld)
    root.updateMatrixWorld(true)
    worn.legs.read(this.toSkirt.copy(root.matrixWorld).invert())
    worn.age += dt
    worn.skirt.drape(worn.swing.update(root, dt, Math.max(0, 1 - worn.age / GUST_SEC)), worn.legs)
  }

  /** Before she changes skin or outfit: the costume comes off, and goes back over the new clothes on the next frame. */
  undress(): void {
    this.takeOff()
    this.waist = null
  }

  private takeOff(): void {
    if (!this.worn) return
    disposeTree(this.worn.skirt.root)
    this.worn = null
    this.blouse.takeOff()
    for (const piece of this.hidden) piece.visible = true
    for (const piece of this.shown) piece.visible = false
    this.hidden.length = this.shown.length = 0
  }

  dispose(): void {
    this.takeOff()
    this.vrm = null
  }
}
