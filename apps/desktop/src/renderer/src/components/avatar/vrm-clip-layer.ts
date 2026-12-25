import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { loadHumanoidClips, openingPose } from './vrm-clip-build'

/**
 * Motion-captured `.vrma` clips blended over the procedural pose. A procedural rig alone reads as a
 * mannequin: it lacks the weight shifts, settling and whole-body phrasing of captured motion. The
 * clip only owns the skeleton; face, gaze and the additive ambient layers keep running on top.
 */
export class VrmClipLayer {
  private mixer?: THREE.AnimationMixer
  private readonly clips = new Map<string, THREE.AnimationClip>()
  private current?: THREE.AnimationAction
  private currentName?: string
  private weight = 0
  private target = 0
  private fadeRate = 3
  private bones: THREE.Object3D[] = []
  private readonly held = new Map<THREE.Object3D, THREE.Quaternion>()
  /**
   * What the mixer last wrote per bone. three's PropertyMixer only writes a value that changed, so in a
   * still stretch of a capture it writes nothing; the procedural frame had already reset the bone and
   * the body snapped ("teleported") to rest. Restoring this before `mixer.update` keeps the clip there.
   */
  private readonly written = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly fades = new Map<THREE.AnimationAction, { from: number; to: number; t: number; span: number }>()
  private readonly hipsWritten = new THREE.Vector3()
  private primed = false
  private readonly hipsRest = new THREE.Vector3()
  private readonly hipsBase = new THREE.Vector3()
  private hips?: THREE.Object3D
  /** Seconds left before a one-shot hands the body back, when the action is shorter than its capture. */
  private holdLeft = Number.POSITIVE_INFINITY
  /** Lazily cloned twin per clip: replaying a clip mid-play crossfades from its twin instead of rewinding in place. */
  private readonly twins = new Map<string, THREE.AnimationClip>()
  private readonly openings = new Map<string, Map<string, THREE.Quaternion>>()
  /** Shoulders to fingers: a procedural gesture can take them while the clip keeps the rest of the body. */
  private limbs = new Set<THREE.Object3D>()
  private arms = 1
  private armsTarget = 1
  private armsRate = 3

  async attach(vrm: VRM, urls: Record<string, string>): Promise<void> {
    const { clips, failure } = await loadHumanoidClips(vrm, urls)
    const limbs = new Set<THREE.Object3D>()
    for (const side of ['left', 'right'] as const) {
      vrm.humanoid.getNormalizedBoneNode(`${side}Shoulder`)?.traverse((node) => limbs.add(node))
    }
    this.adopt(vrm.scene, vrm.humanoid.getNormalizedBoneNode('hips') ?? undefined, clips, limbs)
    if (failure) throw failure
  }

  /** Wires already-built clips to the skeleton under `root`. */
  adopt(
    root: THREE.Object3D,
    hips: THREE.Object3D | undefined,
    clips: Map<string, THREE.AnimationClip>,
    limbs = new Set<THREE.Object3D>(),
  ): void {
    // Modelo novo no mesmo `VrmAvatar` (segundo `load()`): o mixer, a ação corrente e os scratch
    // bones pertencem ao esqueleto descartado — sem este reset, `playing` reportaria o clipe dele e
    // o `play` em loop curto-circuitaria sem ligar ação no mixer novo, prendendo os ossos antigos.
    this.mixer?.stopAllAction()
    this.mixer = new THREE.AnimationMixer(root)
    this.current = undefined
    this.currentName = undefined
    this.weight = 0
    this.target = 0
    this.holdLeft = Number.POSITIVE_INFINITY
    this.fades.clear()
    this.twins.clear()
    this.held.clear()
    this.written.clear()
    this.clips.clear()
    this.openings.clear()
    this.limbs = limbs
    this.hips = hips
    if (hips) this.hipsRest.copy(hips.position)
    for (const [name, clip] of clips) {
      this.clips.set(name, clip)
      this.openings.set(name, openingPose(clip))
    }
    const tracked = new Set<THREE.Object3D>()
    for (const clip of this.clips.values()) {
      for (const track of clip.tracks) {
        const node = root.getObjectByName(track.name.split('.')[0] ?? '')
        if (node) tracked.add(node)
      }
    }
    this.bones = [...tracked]
    // One scratch quaternion per bone, reused every frame by `blend`.
    for (const bone of this.bones) {
      this.held.set(bone, new THREE.Quaternion())
      this.written.set(bone, new THREE.Quaternion())
    }
    this.primed = false
  }

  has(name: string): boolean {
    return this.clips.has(name)
  }

  get playing(): string | undefined {
    return this.target > 0 ? this.currentName : undefined
  }

  /** Remaining seconds of a one-shot clip; loops report Infinity. */
  get remaining(): number {
    const action = this.current
    if (!action || this.target === 0) return 0
    if (action.loop === THREE.LoopRepeat) return Number.POSITIVE_INFINITY
    const clipLeft = (action.getClip().duration - action.time) / action.timeScale
    return Math.max(0, Math.min(clipLeft, this.holdLeft))
  }

  /** Seconds to reach a clip's first frame from the pose on screen: a far one needs a longer swing. */
  private approach(name: string, fade: number): number {
    if (fade <= 0) return 0
    const opening = this.openings.get(name)
    let gap = 0
    for (const bone of this.bones) {
      const start = opening?.get(bone.name)
      if (start) gap = Math.max(gap, bone.quaternion.angleTo(start))
    }
    return Math.min(MAX_APPROACH_SEC, fade + gap * APPROACH_SEC_PER_RAD)
  }

  /** `hold` caps a one-shot at the action's own length: a 12 s capture must not outlive a 3 s gesture. */
  play(name: string, options: { loop?: boolean; fade?: number; speed?: number; hold?: number } = {}): boolean {
    const clip = this.clips.get(name)
    if (!clip || !this.mixer) return false
    const { loop = false, speed = 1, hold = Number.POSITIVE_INFINITY } = options
    const fade = this.approach(name, options.fade ?? 0.4)
    const live = this.current && this.weight > 0 && this.currentName === name
    if (live && loop) {
      // The loop is still on screen: keep its phase and just fade the layer back up.
      this.target = 1
      this.fadeRate = 1 / Math.max(0.05, fade)
      return true
    }
    const next = this.mixer.clipAction(live && this.current?.getClip() === clip ? this.twin(name, clip) : clip)
    next.reset()
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Number.POSITIVE_INFINITY : 1)
    next.clampWhenFinished = true
    next.timeScale = speed
    next.play()
    this.handOver(next, fade)
    this.current = next
    this.currentName = name
    this.target = 1
    this.fadeRate = 1 / Math.max(0.05, fade)
    this.holdLeft = loop ? Number.POSITIVE_INFINITY : hold
    return true
  }

  /**
   * Eased crossfade. three's `crossFadeFrom` ramps linearly (motion starts at full speed and stops dead)
   * and fades the outgoing action from weight 1, so a gesture landing mid-crossfade snapped the idle
   * from 0.1 to full in one frame. Every live action fades from its visible weight instead.
   */
  private handOver(next: THREE.AnimationAction, fade: number): void {
    for (const [action, f] of this.fades) {
      if (action !== next) Object.assign(f, { from: action.weight, to: 0, t: 0, span: fade })
    }
    // A twin replayed while still fading out starts from where it is, not from zero.
    const from = this.fades.has(next) ? next.weight : this.current ? 0 : 1
    this.fades.set(next, { from, to: 1, t: 0, span: fade })
  }

  private advanceFades(dt: number): void {
    for (const [action, f] of this.fades) {
      f.t = Math.min(f.span, f.t + dt)
      action.weight = f.from + (f.to - f.from) * smooth(f.span > 0 ? f.t / f.span : 1)
      if (f.t < f.span || f.to > 0) continue
      action.stop()
      this.fades.delete(action)
    }
  }

  private twin(name: string, clip: THREE.AnimationClip): THREE.AnimationClip {
    let twin = this.twins.get(name)
    if (!twin) {
      twin = clip.clone()
      this.twins.set(name, twin)
    }
    // Alternate: the twin's own replay goes back to the original.
    this.twins.set(name, clip)
    this.clips.set(name, twin)
    return twin
  }

  /** Off: the clip gives up the arms only, so a gesture rides on the captured stance and torso. */
  setArms(on: boolean, fade = 0.3): void {
    this.armsTarget = on ? 1 : 0
    this.armsRate = 1 / Math.max(0.05, fade)
  }

  stop(fade = 0.5): void {
    this.target = 0
    this.fadeRate = 1 / Math.max(0.05, fade)
  }

  /** Call after the procedural pose is written: blends the clip over it by the current weight. */
  blend(dt: number): void {
    const mixer = this.mixer
    if (!mixer || !this.current) return
    this.holdLeft -= dt
    if (this.remaining <= 0.35 && this.current.loop !== THREE.LoopRepeat) this.target = 0
    this.weight +=
      Math.sign(this.target - this.weight) * Math.min(Math.abs(this.target - this.weight), dt * this.fadeRate)
    if (this.weight <= 0) {
      if (this.target === 0) this.release()
      return
    }
    const hipsBase = this.hipsBase.copy(this.hipsRest)
    this.sample(mixer, dt)
    this.arms +=
      Math.sign(this.armsTarget - this.arms) * Math.min(Math.abs(this.armsTarget - this.arms), dt * this.armsRate)
    const w = smooth(this.weight)
    const wArms = w * smooth(this.arms)
    for (const bone of this.bones) {
      const base = this.held.get(bone)
      if (base) bone.quaternion.copy(base.slerp(bone.quaternion, this.limbs.has(bone) ? wArms : w))
    }
    if (this.hips) this.hips.position.lerpVectors(hipsBase, this.hips.position, w)
  }

  /**
   * Runs the mixer on its own last output, not on the procedural pose: the mixer skips a write when
   * the clip value is unchanged, which left the rest pose on screen during still stretches.
   */
  private sample(mixer: THREE.AnimationMixer, dt: number): void {
    // First run: the mixer's change cache starts at the bones' current values, so ours does too.
    if (!this.primed) this.prime()
    for (const bone of this.bones) {
      this.held.get(bone)?.copy(bone.quaternion)
      const written = this.written.get(bone)
      if (written) bone.quaternion.copy(written)
    }
    this.hips?.position.copy(this.hipsWritten)
    this.advanceFades(dt)
    mixer.update(dt)
    for (const bone of this.bones) this.written.get(bone)?.copy(bone.quaternion)
    if (this.hips) this.hipsWritten.copy(this.hips.position)
  }

  private prime(): void {
    for (const bone of this.bones) this.written.get(bone)?.copy(bone.quaternion)
    if (this.hips) this.hipsWritten.copy(this.hips.position)
    this.primed = true
  }

  /** `stop()` makes three put every bone back where it was when the clip began: keep this frame's pose. */
  private release(): void {
    for (const bone of this.bones) this.held.get(bone)?.copy(bone.quaternion)
    this.mixer?.stopAllAction()
    this.fades.clear()
    this.current = undefined
    for (const bone of this.bones) {
      const pose = this.held.get(bone)
      if (pose) bone.quaternion.copy(pose)
    }
    this.primed = false
    this.resetHips()
  }

  private resetHips(): void {
    this.hips?.position.copy(this.hipsRest)
  }

  /**
   * Every bone a clip drives starts the frame at rest. The rig does not write all of them (feet, toes,
   * upper chest): those kept the clip's last value and never blended back.
   */
  resetPose(): void {
    for (const bone of this.bones) bone.quaternion.identity()
    this.resetHips()
  }
}

/** A clip that opens with the arms overhead gets the time an arm takes to go up there. */
const APPROACH_SEC_PER_RAD = 0.22
const MAX_APPROACH_SEC = 0.9

const smooth = (t: number) => t * t * (3 - 2 * t)
