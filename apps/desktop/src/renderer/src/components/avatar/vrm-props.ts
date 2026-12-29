import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { EMOTE_BURSTS } from '../../lib/emote-bursts'
import { EMOTE_SOUNDS, publishEmoteSound } from '../../lib/emote-sounds'
import { publishScreenBurst, randomLanding, type ScreenBurst } from '../../lib/screen-burst'
import { isStageFree } from '../../lib/stage'
import { during } from './emotes/emote-track'
import { ACTION_FX } from './props/action-fx'
import { HeldProp } from './props/held-prop'
import { ParticleField } from './props/particle-field'
import { presence } from './props/prop-kit'
import { PropRig } from './props/prop-rig'
import type { ActionFx, EmitterSpec, PropClock } from './props/prop-types'
import { ThrownProp } from './props/thrown-prop'
import { actionPace, BODY_ACTION_SECONDS, drinkSip } from './vrm-body-rig'
import type { Vec3 } from './vrm-wind'

const UP = new THREE.Vector3(0, 1, 0)
/** Reduced motion keeps the object and drops most of what flies around it. */
const REDUCED_SHARE = 0.15

interface Emitter {
  spec: EmitterSpec
  field: ParticleField
  opened: boolean
}

type Landing = Pick<ScreenBurst, 'x' | 'y'>

interface Playing {
  action: VrmBodyAction
  fx: ActionFx
  held: HeldProp[]
  thrown?: ThrownProp
  landing: Landing
  emitters: Emitter[]
  /** Screen bursts already fired. */
  fired: number
  /** Sound cues already played. */
  heard: number
  progress: number
  /** Seconds on stage; `joined`: she came into it halfway. */
  age: number
  joined: boolean
}

const origin = new THREE.Vector3()
const lips = new THREE.Vector3()
const toLips = new THREE.Vector3()
const aimed = new THREE.Quaternion()
const lens = new THREE.Quaternion()

/** Everything an action puts on stage: what she holds, what she throws and what fills the air around her. */
export class VrmActionProps {
  private rig: PropRig | null = null
  private playing: Playing | null = null
  /** Particles outlive the action that made them. */
  private readonly settling: ParticleField[] = []
  private reduced = false
  private silent = false

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly stage?: HTMLCanvasElement,
  ) {}

  attach(vrm: VRM): void {
    this.rig = PropRig.from(vrm)
  }

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced
  }

  /** An emote's own object is in her hands: anything she holds for longer should give way. */
  get busy(): boolean {
    return Boolean(this.playing?.thrown || this.playing?.held.length)
  }

  /** Metres of air the running action needs above her head. */
  get headroom(): number {
    return this.playing?.fx.headroom ?? 0
  }

  /** The running action has a seat of its own on stage. */
  get seat(): boolean {
    return this.playing?.fx.seat ?? false
  }

  /** The weather of the running action, on top of the day's breeze. */
  addWind(out: Vec3): void {
    const wind = this.playing?.fx.wind
    if (!this.playing || !wind) return
    const { progress, age } = this.playing
    const share = during(progress, wind.from, wind.to) * (0.8 + 0.2 * Math.sin(age * 7))
    out.x += wind.push[0] * share
    out.y += wind.push[1] * share
    out.z += wind.push[2] * share
  }

  /** Call after `vrm.update()`, so the hands' world transforms are current. */
  update(dt: number, action: string | undefined, progress: number, silent = false): void {
    const rig = this.rig
    if (!rig) return
    this.silent = silent
    this.follow(action, progress)
    if (this.playing) this.act(this.playing, rig, dt, progress)
    this.settle(dt)
  }

  private follow(action: string | undefined, progress: number): void {
    const running = progress < 1 ? action : undefined
    const now = this.playing
    // The same emote again starts its film from zero.
    if (now && now.action === running && progress >= now.progress) return
    this.stop()
    if (running) this.start(running as VrmBodyAction, progress)
  }

  private start(action: VrmBodyAction, progress: number): void {
    const fx = ACTION_FX[action] ?? (EMOTE_BURSTS[action] ? {} : undefined)
    if (!fx) return
    const landing = randomLanding()
    const hitAt = EMOTE_BURSTS[action]?.[0]?.at ?? 1
    this.playing = {
      action,
      fx,
      held: (fx.props ?? []).map((spec) => new HeldProp(this.scene, spec)),
      thrown: fx.throws && new ThrownProp(this.scene, fx.throws, hitAt, landing),
      landing,
      emitters: (fx.emitters ?? []).map((spec) => ({ spec, field: this.openField(spec), opened: false })),
      fired: 0,
      heard: 0,
      progress: 0,
      age: 0,
      joined: progress > 0.1,
    }
  }

  private openField(spec: EmitterSpec): ParticleField {
    const field = new ParticleField(spec)
    this.scene.add(field.mesh)
    return field
  }

  private act(now: Playing, rig: PropRig, dt: number, progress: number): void {
    const clock: PropClock = { progress, time: progress * BODY_ACTION_SECONDS[now.action] }
    now.progress = progress
    now.age += dt
    // Joined halfway: the object waits for the hands to come up.
    const ready = now.joined ? THREE.MathUtils.smoothstep(now.age, 0.7, 1.1) : 1
    now.held.forEach((prop, i) => {
      const spec = now.fx.props?.[i]
      prop.place(rig, spec ? ready * presence(progress, spec.from, spec.to, actionPace(now.action)) : 0, clock)
    })
    if (now.action === 'drink') this.aimAtLips(now.held[0].root, rig, drinkSip(progress))
    now.held.forEach((prop, i) => {
      const straw = now.fx.props?.[i].straw
      if (straw) this.aimAtLips(prop.root, rig, 0, straw)
    })
    now.thrown?.update(rig, this.camera, clock)
    for (const emitter of now.emitters) this.emit(now, emitter, rig, dt, progress)
    this.fireBursts(now, rig, progress)
    this.sound(now, progress)
  }

  private emit(now: Playing, emitter: Emitter, rig: PropRig, dt: number, progress: number): void {
    const { spec, field } = emitter
    if (progress < spec.from || (progress > spec.to && emitter.opened)) return
    const share = this.reduced ? REDUCED_SHARE : 1
    this.originInto(origin, now, spec, rig)
    if (!emitter.opened) {
      emitter.opened = true
      field.spawn(Math.round((spec.burst ?? 0) * share), origin)
    }
    field.pour(dt, origin, share)
  }

  private originInto(out: THREE.Vector3, now: Playing, { origin: from, at }: EmitterSpec, rig: PropRig): void {
    if (typeof from === 'number') {
      out.set(...(at ?? [0, 0, 0]))
      now.held[from]?.root.localToWorld(out)
      return
    }
    rig.anchorInto(out, from)
    if (at) out.add(lips.set(...at))
  }

  private fireBursts(now: Playing, rig: PropRig, progress: number): void {
    const cues = EMOTE_BURSTS[now.action] ?? []
    while (now.fired < cues.length && progress >= cues[now.fired].at) {
      const { id, atHand } = cues[now.fired]
      publishScreenBurst({ id, silent: this.silent, ...this.onWindow(atHand ? this.handOnStage(rig) : now.landing) })
      now.fired++
    }
  }

  private sound(now: Playing, progress: number): void {
    const cues = EMOTE_SOUNDS[now.action] ?? []
    if (this.silent) return
    while (now.heard < cues.length && progress >= cues[now.heard].at) publishEmoteSound(cues[now.heard++].id)
  }

  private handOnStage(rig: PropRig): Landing {
    rig.anchorInto(lips, 'right').project(this.camera)
    const at = { x: (lips.x + 1) / 2, y: (1 - lips.y) / 2 }
    // The picture may be larger than the shot she is framed in (`VrmAvatar.resize`).
    const view = this.camera.view
    if (!view?.enabled) return at
    return {
      x: (at.x * view.width + view.offsetX) / view.fullWidth,
      y: (at.y * view.height + view.offsetY) / view.fullHeight,
    }
  }

  /** The burst covers the stage; the skin preview may be only part of it. */
  private onWindow({ x, y }: Landing): Landing {
    const canvas = this.stage?.getBoundingClientRect()
    if (isStageFree() || !canvas?.width || !canvas.height) return { x, y }
    return { x: (canvas.left + x * canvas.width) / innerWidth, y: (canvas.top + y * canvas.height) / innerHeight }
  }

  /** Near the face the fist turns the bottle so its neck meets the lips; far away it stays in the grip. */
  private aimAtLips(bottle: THREE.Object3D, rig: PropRig, sip: number, straw?: number): void {
    toLips.copy(rig.anchorInto(lips, 'mouth')).sub(bottle.position)
    const far = toLips.length()
    const near = 1 - THREE.MathUtils.smoothstep(far, straw ?? 0.15, 0.35)
    if (near <= 0) return
    toLips.normalize()
    toLips.y -= sip * 0.35
    toLips.normalize()
    bottle.quaternion.slerp(aimed.setFromUnitVectors(UP, toLips), near)
    const slide = straw ? THREE.MathUtils.clamp(far - straw, -0.04, 0.04) : 0.02
    bottle.position.addScaledVector(toLips, slide * near)
  }

  private settle(dt: number): void {
    this.camera.getWorldQuaternion(lens)
    for (const { field } of this.playing?.emitters ?? []) field.step(dt, lens)
    for (let i = this.settling.length - 1; i >= 0; i--) {
      const field = this.settling[i]
      field.step(dt, lens)
      if (field.alive > 0) continue
      field.dispose()
      this.settling.splice(i, 1)
    }
  }

  private stop(): void {
    const now = this.playing
    if (!now) return
    this.playing = null
    for (const prop of now.held) prop.dispose()
    now.thrown?.dispose()
    this.settling.push(...now.emitters.map(({ field }) => field))
  }

  dispose(): void {
    this.stop()
    for (const field of this.settling) field.dispose()
    this.settling.length = 0
  }
}
