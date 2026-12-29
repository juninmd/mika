import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type AvatarMood, MoodShift } from '../../lib/avatar-mood'
import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import { type SpringState, springTo } from './damped-spring'
import { ACTION_FX } from './props/action-fx'
import type { VrmActionClock } from './vrm-action-clock'
import { ARM_REST, type ArmPose, BODY_ACTION_SECONDS, isVrmBodyAction, VrmArmDriver } from './vrm-body-rig'
import { VrmClipLayer } from './vrm-clip-layer'
import { ARMLESS_FADE_SEC, CLIPS_WITHOUT_ARMS, IDLE_CLIP, VRM_ACTION_CLIPS, VRM_CLIP_URLS } from './vrm-clips'
import { VrmConversationLayer } from './vrm-conversation'
import { VrmDeskWork } from './vrm-desk-work'
import { VrmFidgetLayer } from './vrm-fidget'
import { FootPlant } from './vrm-foot-plant'
import { GazeDriver, HEAD_BACK_LIMIT } from './vrm-gaze'
import { GlanceDriver } from './vrm-glance'
import { HandRest } from './vrm-hand-rest'
import { type IdleGate, VrmIdleScheduler } from './vrm-idle'
import { applyFidget, applyFingerLife, applyIdleMotion, idleMotion } from './vrm-idle-motion'
import { type IdleState, VrmIdleStateLayer } from './vrm-idle-states'
import { BARE_LAP, type LapHeight } from './vrm-look'
import { MOOD_MANNERS, VrmMoodLayer } from './vrm-mood'
import { standingLeg } from './vrm-organic'
import {
  addBodyPoseOffsets,
  animateVrmHead,
  applyGaze,
  closeKnees,
  leanIntoSeat,
  readArmPose,
  seatedShare,
  sitBack,
  writeArmPose,
  writeStance,
} from './vrm-pose'
import { attachEyeTarget } from './vrm-scene-setup'
import { VrmSpeechGesture } from './vrm-speech-gesture'
import { VrmWalk } from './vrm-walk'

/** Quick enough to keep up with a skipping rope (1/s). */
const LEAP_OMEGA = 45
const POSE_KEYS = Object.keys(ARM_REST) as (keyof ArmPose)[]

export class VrmBodyDriver {
  readonly lookTarget = new THREE.Object3D()
  readonly eyeTarget = new THREE.Object3D()
  private readonly headOrigin = new THREE.Vector3()
  private readonly gaze = new GazeDriver()
  private readonly arms = new VrmArmDriver()
  private readonly idle = new VrmIdleScheduler()
  private readonly clips = new VrmClipLayer()
  private readonly fidgets = new VrmFidgetLayer()
  private readonly states = new VrmIdleStateLayer()
  private readonly feet = new FootPlant()
  private readonly walk = new VrmWalk()
  private readonly hands = new HandRest()
  private readonly glance = new GlanceDriver()
  /** Nod and headshake, kept apart so they land on top of the captured head. */
  private readonly headMotion = new THREE.Object3D()
  /** Rest (or the action) plus the idle state's and the speech's offsets; written in place every frame. */
  private readonly statePose: ArmPose = { ...ARM_REST }
  /** Reused gates: no object literal per frame. */
  private readonly quietGate: IdleGate = { busy: false, enabled: true }
  private readonly poseGate: IdleGate = { busy: false, enabled: true }
  private handsBusy = false
  private hour = new Date().getHours()
  private hourAt = 0
  private bodyPose: Readonly<ArmPose> = ARM_REST
  private nodImpulse = 0
  private jumpImpulse = 0
  /** Eased, so an emote cut short in mid-air lands instead of dropping. */
  private readonly leap: SpringState = { value: 0, velocity: 0 }
  private cursorX = 0
  private cursorY = 0
  private sceneBaseY = 0
  private sceneBaseX = 0
  private sceneBaseZ = 0
  private sceneBaseTurn = 0
  private readonly ambient: SpringState = { value: 1, velocity: 0 }
  private readonly speech = new VrmSpeechGesture()
  private readonly conversation = new VrmConversationLayer()
  private readonly mood = new VrmMoodLayer()
  private readonly moodShift = new MoodShift()
  /** The action on stage is an idle whim with nothing in her hands: it gives way to a conversation. */
  private whim = false
  readonly desk = new VrmDeskWork()

  constructor(scene: THREE.Scene) {
    scene.add(this.lookTarget, this.eyeTarget)
    this.lookTarget.position.set(0, 1.4, 2)
  }

  attach(vrm: VRM): void {
    attachEyeTarget(vrm, this.eyeTarget)
    this.sceneBaseY = vrm.scene.position.y
    this.sceneBaseX = vrm.scene.position.x
    this.sceneBaseZ = vrm.scene.position.z
    this.sceneBaseTurn = vrm.scene.rotation.y
    if (vrm.humanoid) {
      this.feet.attach(vrm)
      this.hands.attach(vrm)
      this.desk.attach(vrm)
    }
    // VRM loads in T-pose; apply the same ARM_REST actions return to, or the first action "corrects" the pose.
    this.applyArmPose(vrm, ARM_REST)
  }

  /** Tells the hands which clothes she has on. */
  wear(vrm: VRM, lap: LapHeight = BARE_LAP): void {
    this.desk.wear(lap)
    if (vrm.humanoid) this.hands.wear(vrm, lap)
  }

  /** Loads the captured clips; the procedural rig keeps her moving if they fail. */
  loadClips(vrm: VRM): Promise<void> {
    return this.clips.attach(vrm, VRM_CLIP_URLS)
  }

  play(name: string, from = 0): void {
    this.whim = false
    const clip = VRM_ACTION_CLIPS[name as keyof typeof VRM_ACTION_CLIPS] ?? name
    // The capture ends with the action (peaceSign runs 11.7 s for a 3 s gesture), then idle crossfades in.
    const hold = isVrmBodyAction(name) ? BODY_ACTION_SECONDS[name] : undefined
    const armless = CLIPS_WITHOUT_ARMS.has(clip)
    if (this.clips.play(clip, { fade: armless ? ARMLESS_FADE_SEC : 0.35, hold }) && !armless) return
    if (name === 'nod') this.nod()
    this.arms.play(name, from)
  }

  /** Who has the floor. A conversation that starts sends the idle whim away, so the posture can come in. */
  setConversation(phase: ConversationPhase): void {
    this.conversation.set(phase)
    if (phase === 'idle' || !this.whim) return
    this.whim = false
    this.arms.release()
    if (this.clips.playing !== IDLE_CLIP) this.clips.stop(0.8)
  }

  /** How the sentence on her lips is said (`VrmSpeechGesture.setManner`). */
  setManner(tone: SpeechTone, energy: number): void {
    this.speech.setManner(tone, energy)
  }

  /** The mood she is in: how she stands, what she does by herself, and one gesture on the turn into it. */
  setMood(mood: AvatarMood): void {
    if (!this.moodShift.set(mood)) return
    this.mood.set(mood)
    this.idle.setMood(mood)
    this.states.setMood(mood, mood !== 'neutral')
  }

  /** Velocidade angular da cabeça (rad/s) — a piscada acompanha giros largos. */
  get gazeSpeed(): number {
    return this.gaze.speed
  }

  /** Something owns the arms: a procedural action, a captured clip other than the idle loop, or the coding desk. */
  get gesturing(): boolean {
    return this.arms.playing || (this.clips.playing ?? IDLE_CLIP) !== IDLE_CLIP || this.desk.busy
  }

  /** She is holding something: idle poses that need both hands wait. */
  setHandsBusy(busy: boolean): void {
    this.handsBusy = busy
  }

  /** 0 standing … 1 on a seat, in the frame just posed. */
  get seated(): number {
    return seatedShare(this.bodyPose)
  }

  playIdleState(state: IdleState): void {
    this.states.play(state)
  }

  /** On a festive date: what she plays with by herself every few minutes. */
  setFestiveEmotes(emotes: readonly VrmBodyAction[]): void {
    this.idle.setFestive(emotes)
  }

  /** Skin stage: idle states come within seconds, so a visitor sees them. */
  setShowcase(showcase: boolean): void {
    this.states.setShowcase(showcase)
  }

  nod(): void {
    this.nodImpulse = 1
  }

  jump(): void {
    this.jumpImpulse = 1
  }

  setCursorTarget(x: number, y: number): void {
    this.lookTarget.position.set(x * 1.2, 1.4 - y * 0.6, 2)
    this.cursorX = x
    this.cursorY = y
  }

  readArmRotations(vrm: VRM | null): ArmPose {
    return readArmPose(vrm?.humanoid, this.bodyPose)
  }

  update(
    vrm: VRM,
    dt: number,
    elapsed: number,
    action: VrmActionClock,
    speaking = false,
    volume = 0,
    idleEnabled = true,
  ): void {
    const humanoid = vrm.humanoid
    if (!humanoid) return
    this.clips.resetPose()
    writeStance(humanoid, standingLeg(elapsed, 6.5, 1))
    this.nodImpulse = Math.max(0, this.nodImpulse - dt * 1.5)
    this.jumpImpulse = Math.max(0, this.jumpImpulse - dt * 2)
    const actionPose = this.arms.advance(dt, this.cursorX, this.cursorY) ?? ARM_REST
    this.desk.advance(dt, elapsed)
    const gesturing = this.gesturing
    this.quietGate.busy = gesturing || speaking || this.conversation.phase !== 'idle'
    this.quietGate.enabled = idleEnabled && !this.handsBusy
    const talk = this.speech.advance(dt, speaking, volume, gesturing)
    const stance = this.conversation.advance(dt, gesturing, this.handsBusy)
    const mood = this.mood.advance(dt, gesturing)
    this.applyArmPose(vrm, this.layered(this.desk.pose(actionPose), talk, stance, mood, dt, elapsed))
    // A held idle state is the idle pose for now: no random full-pose action on top of it.
    this.poseGate.busy = this.quietGate.busy || this.states.current !== null
    this.poseGate.enabled = idleEnabled && !this.handsBusy
    this.actOnHerOwn(dt, action)
    addBodyPoseOffsets(humanoid, ARM_REST)
    this.driveIdleClip(idleEnabled)
    this.clips.blend(dt)
    addBodyPoseOffsets(humanoid, this.bodyPose, ARM_REST)
    closeKnees(humanoid, this.bodyPose)
    leanIntoSeat(humanoid, this.bodyPose)
    this.addAmbient(vrm, dt, elapsed, speaking)
    this.moveHead(vrm, dt, action, speaking)
    this.hands.apply(vrm.scene, this.seated, dt, this.desk)
  }

  /** The turn into a new mood first, then the everyday whims. */
  private actOnHerOwn(dt: number, action: VrmActionClock): void {
    const turned = this.moodShift.tick(dt, this.poseGate.enabled && !this.poseGate.busy)
    const shift = turned && MOOD_MANNERS[turned].shift
    const chosen = shift ?? (this.moodShift.waiting ? null : this.idle.tick(dt, this.poseGate))
    if (!chosen) return
    // What she holds, what flies around her and the face of a new mood follow the clock, not the arms.
    if (shift || chosen in ACTION_FX) action.start(chosen, true)
    this.play(chosen)
    this.whim = !(chosen in ACTION_FX)
  }

  /** Everything alive underneath the pose: breath, weight, fidgets, and the feet that hold the floor. */
  private addAmbient(vrm: VRM, dt: number, elapsed: number, speaking: boolean): void {
    // Never frozen: softened under poses and speech so gestures still read. A critically damped
    // spring, not a lerp: the crossfade into a gesture starts without a kink.
    const sway = springTo(this.ambient, this.arms.playing ? 0.55 : speaking ? 0.7 : 1, 4, dt)
    const ambient = idleMotion(elapsed)
    applyIdleMotion(vrm.humanoid, ambient, sway)
    applyFingerLife(vrm.humanoid, elapsed, sway)
    // Micro-idles ride on top of the clip and the ambient sway, and yield to gestures and speech.
    const fidget = this.fidgets.advance(dt, this.quietGate, this.cursorX, this.cursorY)
    applyFidget(vrm.humanoid, fidget)
    const jump = Math.sin(this.jumpImpulse * Math.PI) * 0.08 + springTo(this.leap, this.arms.leap, LEAP_OMEGA, dt)
    const root = vrm.scene
    const { x, z, turn, spin } = this.walk.advance(dt, this.arms.run, this.arms.stroll)
    root.rotation.y = this.sceneBaseTurn + turn + spin + ambient.bodyTurn * sway
    root.position.x = this.sceneBaseX + x + ambient.bodyShift * sway + fidget.bodyShift
    root.position.y = this.sceneBaseY + jump + this.bodyPose.hipsY + ambient.bodyBob * sway
    root.position.z = this.sceneBaseZ + z - sitBack(this.bodyPose)
    const rest = {
      x: this.sceneBaseX + x,
      y: this.sceneBaseY,
      z: this.sceneBaseZ + z,
      turn: this.sceneBaseTurn + turn + spin,
      spin,
    }
    this.feet.apply(root, rest, jump, dt)
  }

  private moveHead(vrm: VRM, dt: number, action: VrmActionClock, speaking: boolean): void {
    const head = vrm.humanoid.getNormalizedBoneNode('head')
    const { rotation: extra } = this.headMotion
    animateVrmHead(this.headMotion, this.nodImpulse, action.remaining, action.duration, action.name)
    if (head) {
      head.rotation.x += extra.x
      head.rotation.y += extra.y
    }
    const onScreen =
      action.remaining > 0 ? action.name : (this.desk.reading ?? this.states.current ?? this.conversation.subject)
    this.glance.aim(onScreen, speaking, dt)
    // Nod and headshake actions own the bone while playing; gaze yields.
    const busy = this.nodImpulse > 0 || action.isPlaying('shakehead')
    applyGaze(vrm, this.gaze, this.glance, this.lookTarget, this.eyeTarget, this.headOrigin, busy, dt, this.walk)
    if (head) head.rotation.x = Math.max(head.rotation.x, -HEAD_BACK_LIMIT)
  }

  /** Adds the idle state, the talking hands, the conversation posture and the mood (each on its own springs) over the rest or action pose. */
  private layered(
    pose: Readonly<ArmPose>,
    talk: Readonly<ArmPose>,
    stance: Readonly<ArmPose>,
    mood: Readonly<ArmPose>,
    dt: number,
    elapsed: number,
  ): Readonly<ArmPose> {
    if (elapsed - this.hourAt > 60) {
      this.hour = new Date().getHours()
      this.hourAt = elapsed
    }
    const offsets = this.states.advance(dt, this.quietGate, this.hour)
    const out = this.statePose
    for (const key of POSE_KEYS) out[key] = pose[key] + offsets[key] + talk[key] + stance[key] + mood[key]
    return out
  }

  /**
   * The captured idle loop is the resting body: gestures, idle states and talking hands only borrow the
   * arms from it. It is autonomous motion like the idle poses, so a backgrounded or reduced-motion
   * window (`idleEnabled` off) holds the rest pose.
   */
  private driveIdleClip(idleEnabled: boolean): void {
    const playing = this.clips.playing
    const borrowed =
      this.arms.playing ||
      this.states.current !== null ||
      this.speech.active ||
      this.conversation.active ||
      this.desk.busy
    const captured = playing !== undefined && playing !== IDLE_CLIP && !CLIPS_WITHOUT_ARMS.has(playing)
    this.clips.setArms(!borrowed || captured, 0.5)
    if (!idleEnabled) {
      if (playing === IDLE_CLIP) this.clips.stop(0.3)
      return
    }
    if (!playing) this.clips.play(IDLE_CLIP, { loop: true, fade: 0.8 })
  }

  private applyArmPose(vrm: VRM, pose: Readonly<ArmPose>): void {
    this.bodyPose = pose
    writeArmPose(vrm, pose)
  }
}
