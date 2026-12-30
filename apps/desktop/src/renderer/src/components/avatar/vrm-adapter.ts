import type { AvatarTableTool } from '@mika/sdk/contracts'
import { clamp01 } from '@mika/sdk/utils/clamp'
import { type VRM, type VRMHumanBoneName, VRMUtils } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { AcpDeskState } from '../../lib/acp-avatar-cue'
import type { ActivityObject } from '../../lib/activity-object'
import type { AvatarMood } from '../../lib/avatar-mood'
import { AvatarProbe } from '../../lib/avatar-solid'
import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import type { EffectQuality } from '../../lib/effect-quality'
import { FESTIVE_PLAY, type FestiveDate } from '../../lib/festive-calendar'
import { type BeatSample, NO_BEAT } from '../../lib/music-beat'
import { currentRenderPixelRatio } from '../../lib/render-pixel-ratio'
import { rendererLog } from '../../lib/renderer-logger'
import { useEffectsStore } from '../../store/useEffectsStore'
import { MusicCheer } from './activity/music-cheer'
import { VrmActivityHand } from './activity/vrm-activity-hand'
import type { AvatarEngine, AvatarEngineCapabilities, NumberRef, VowelsRef } from './avatar-engine'
import { FestiveCue } from './costume/festive-cue'
import { VrmCostume } from './costume/vrm-costume'
import { type SpringState, springTo } from './damped-spring'
import { mountHaruLighting } from './haru-lighting'
import { VrmHeadwear } from './headwear/vrm-headwear'
import { VrmActionClock } from './vrm-action-clock'
import { actionFace } from './vrm-action-face'
import { applyBeat } from './vrm-beat'
import { BlinkDriver } from './vrm-blink'
import { blushTarget, VrmBlush } from './vrm-blush'
import { VrmBodyDriver } from './vrm-body-driver'
import type { ArmPose } from './vrm-body-rig'
import { VrmCodingDesk } from './vrm-coding-desk'
import type { VrmLifeSnapshot } from './vrm-debug-bridge'
import { applyFabricDetail } from './vrm-fabric'
import { frameDelta } from './vrm-frame-policy'
import { VrmGamingChair } from './vrm-gaming-chair'
import { CameraHeadroom } from './vrm-headroom'
import { IDLE_STATES, type IdleState } from './vrm-idle-states'
import { VrmKatana } from './vrm-katana'
import {
  bodyActionForExpression,
  expressionPreset,
  type LapHeight,
  lapOf,
  ORIGINAL_LOOK,
  speechEnergy,
  type VrmLook,
} from './vrm-look'
import { applyOutlineInk, sharpenTextures, tuneAnimeMaterials, worldPerPixel } from './vrm-materials'
import { MOOD_MANNERS } from './vrm-mood'
import { VisemeSmoother, type VowelWeightsLike, visemeTargets } from './vrm-mouth'
import { AnimePostFx } from './vrm-postfx'
import { VrmActionProps } from './vrm-props'
import {
  addDefaultLights,
  applyLookTints,
  blendPresets,
  disposeVrmScene,
  fitCamera,
  loadVrmGltf,
  readVrmLife,
  stepVrm,
  visibleBounds,
  writeBlink,
  writeVisemes,
} from './vrm-scene-setup'
import { applyHairShine } from './vrm-shine'
import { frameShowcase } from './vrm-showcase-framing'
import { VrmTableHand } from './vrm-table-hand'
import { VrmTrucoHand } from './vrm-truco-hand'
import { DEFAULT_WIND_STRENGTH, SpringWind, type Vec3, windInto } from './vrm-wind'

export type { VowelWeightsLike } from './vrm-mouth'

// Same AvatarEngine contract as the Live2D animator, backed by a VRM model via three.js + @pixiv/three-vrm.

/** How fast the head-shot camera catches up with the head bone (1/s): quick enough for a jump, soft enough not to cancel her sway. */
const HEAD_FOLLOW_RATE = 6
const headNow = new THREE.Vector3()
const NO_EMOTES = [] as const
/** Slow frames hold the action back; under this much (s), catching up would show more than it fixes. */
const IN_STEP_SEC = 0.3
/** Above ~0.5 the happy preset closes her eyes (^^): fine for a laugh, not for the ten seconds she goes on talking. */
const HELD_FACE = 0.42
/** Her eyelids settle in ~1 s: quicker would read as a blink that got stuck. */
const LIDS_OMEGA = 5
/** Floor for the measured head height (m): a model with an odd head bone still gets a frame, not a camera inside her head. */
const MIN_HEAD_HEIGHT = 0.12

export class VrmAvatar implements AvatarEngine {
  readonly capabilities: AvatarEngineCapabilities = { bodyRig: true, namedActions: true }

  private volumeRef?: NumberRef
  private vowelsRef?: VowelsRef

  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  private readonly renderer: THREE.WebGLRenderer
  private vrm: VRM | null = null
  private modelUrl = ''
  private mouthOpen = 0
  private vowels: VowelWeightsLike = { a: 0, i: 0, u: 0, e: 0, o: 0 }
  private expression = 'neutral'
  /** Raw name: `shy` and `love` both collapse to the `happy` preset, but only they blush. */
  private expressionName = 'neutral'
  private expressionIntensity = 0
  /** The face opens a sentence of hers: once the pose is over, it stays on, softer, until she is done. */
  private cuedFace = false
  private speaking = false
  private phase: ConversationPhase = 'idle'
  private tone: SpeechTone = 'statement'
  private mood: AvatarMood = 'neutral'
  private readonly lids: SpringState = { value: 0, velocity: 0 }
  private readonly action = new VrmActionClock()
  private readonly body: VrmBodyDriver
  private readonly props: VrmActionProps
  private readonly codingDesk: VrmCodingDesk
  private readonly katana: VrmKatana
  private readonly trucoHand: VrmTrucoHand
  private readonly tableHand: VrmTableHand
  private readonly activity: VrmActivityHand
  private readonly cheer = new MusicCheer()
  private doing: ActivityObject | null = null
  private readonly headroom = new CameraHeadroom()
  private readonly headwear = new VrmHeadwear(this.scene)
  private readonly costume = new VrmCostume(this.scene)
  private readonly dressing = new FestiveCue()
  private ownLap?: LapHeight
  private lap?: { now: LapHeight | undefined }
  private festive: FestiveDate | null = null
  private readonly chair: VrmGamingChair
  private readonly blink = new BlinkDriver()
  private readonly blush = new VrmBlush()
  private readonly mouth = new VisemeSmoother()
  private readonly presetVelocity: Record<string, number> = {}
  private wind?: SpringWind
  private readonly windNow: Vec3 = { x: 0, y: 0, z: 0 }
  private windStrength = DEFAULT_WIND_STRENGTH
  private postFx?: AnimePostFx
  private postFxEnabled = true
  private idleEnabled = true
  private still = false
  private elapsed = 0
  private releaseHaruLighting?: () => void
  private width = 1
  private height = 1
  private disposed = false
  private solidProbe?: AvatarProbe
  private headOnly = false
  private coding: AcpDeskState = 'off'
  private readonly pointer = new THREE.Raycaster()
  private beat: BeatSample = NO_BEAT
  /** Head bone to crown (hair, hat) in the rest pose, measured once per loaded model. */
  private headHeight = MIN_HEAD_HEIGHT
  /** Camera position relative to the head bone, fixed when the head shot is framed. */
  private readonly headOffset = new THREE.Vector3()

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    // Same as the Live2D stage: without it a hybrid laptop renders the avatar on the iGPU.
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // O post-FX desenha a cena num alvo MSAA próprio e só um quad chega ao canvas: MSAA no canvas
      // era um segundo resolve por quadro sem efeito visível.
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    })
    // WebGLState leaves the GL clear color at (0,0,0,1); RenderPass clears before three pushes alpha 0,
    // so the first post-processed frame came out as an opaque black background.
    this.renderer.setClearColor(0x000000, 0)
    // Cor fiel às texturas do autor: saída sRGB e sem tone mapping — o ACES/Filmic "fotográfico" achata e
    // dessatura a paleta de anime. É o padrão do three; fica explícito para ninguém ligar sem perceber.
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20)
    this.resize(width, height)
    addDefaultLights(this.scene)
    this.body = new VrmBodyDriver(this.scene)
    this.props = new VrmActionProps(this.scene, this.camera, canvas)
    this.codingDesk = new VrmCodingDesk(this.scene)
    // The blade's petals open the same full-screen /sakura storm the chat command does.
    this.katana = new VrmKatana(this.scene, () =>
      useEffectsStore.getState().applyMatchEffect({ effect: 'sakura', mode: 'show' }),
    )
    this.trucoHand = new VrmTrucoHand(this.scene)
    this.tableHand = new VrmTableHand(this.scene)
    this.activity = new VrmActivityHand(this.scene)
    this.chair = new VrmGamingChair(this.scene)
    this.postFx = new AnimePostFx(this.renderer, this.scene, this.camera)
  }

  /**
   * `width` x `height` is the shot she is framed in; the picture runs `spill` px past it on each side, so
   * arms, props and particles that leave the shot are still drawn.
   */
  resize(width: number, height: number, spill = { x: 0, y: 0 }): void {
    this.width = width
    this.height = height
    const [full, tall] = [width + 2 * spill.x, height + 2 * spill.y]
    if (spill.x || spill.y) this.camera.setViewOffset(width, height, -spill.x, -spill.y, full, tall)
    else this.camera.clearViewOffset()
    // Reaplicado a cada resize: a janela pode ter mudado para um monitor com outra densidade.
    this.renderer.setPixelRatio(currentRenderPixelRatio())
    this.renderer.setSize(full, tall, false)
    this.postFx?.syncSize()
    this.fit()
  }

  /** Mini window: frames the head alone instead of the whole body. */
  setHeadOnly(headOnly: boolean): void {
    if (this.headOnly === headOnly) return
    this.headOnly = headOnly
    this.fit()
  }

  private fit(): void {
    this.headroom.reset()
    const frame = this.headOnly ? this.modelFrame() : null
    if (frame) {
      // Crown = live head bone + the head height measured at rest: the bounds alone would frame
      // whatever pose she happened to be in when the window shrank.
      frame.bounds.max.y = frame.head.y + this.headHeight
      this.camera.aspect = this.width / Math.max(1, this.height)
      frameShowcase(this.camera, frame.bounds, 'head', 0, frame.head)
      this.headOffset.subVectors(this.camera.position, frame.head)
    } else {
      fitCamera(this.camera, this.width, this.height, this.vrm, this.headwear.object)
    }
    this.refreshInk()
  }

  /** Head shot: the camera rides the head bone, so a jump or a lean never pushes the face out of the mini window. */
  private followHead(vrm: VRM, dt: number): void {
    const head = vrm.humanoid?.getRawBoneNode('head')
    if (!head) return
    head.getWorldPosition(headNow).add(this.headOffset)
    this.camera.position.lerp(headNow, 1 - Math.exp(-dt * HEAD_FOLLOW_RATE))
  }

  /** Another lens (a selfie): `place` puts the camera wherever it wants around her head. */
  frameWith(place: (camera: THREE.PerspectiveCamera, head: THREE.Vector3) => void): void {
    const frame = this.modelFrame()
    if (!frame || !this.vrm) return
    this.camera.aspect = this.width / Math.max(1, this.height)
    place(this.camera, frame.head)
    this.camera.updateProjectionMatrix()
    const distance = this.camera.position.distanceTo(frame.head)
    applyOutlineInk(this.vrm.scene, worldPerPixel(distance, this.camera.fov, this.height))
  }

  /** For a photo: only the face asked for, open eyes on the lens, and nothing but the pose in her hands. */
  holdStill(lens: THREE.Vector3): void {
    this.still = true
    this.body.lookTarget.position.copy(lens)
  }

  boneAt(name: VRMHumanBoneName): THREE.Vector3 | null {
    return this.vrm?.humanoid?.getRawBoneNode(name)?.getWorldPosition(new THREE.Vector3()) ?? null
  }

  /** O traço tem piso em pixels de tela: recalcula quando o enquadramento ou a janela mudam. */
  private refreshInk(): void {
    const frame = this.modelFrame()
    if (!frame || !this.vrm) return
    const focus = this.headOnly ? frame.head : frame.bounds.getCenter(new THREE.Vector3())
    const distance = this.camera.position.distanceTo(focus)
    applyOutlineInk(this.vrm.scene, worldPerPixel(distance, this.camera.fov, this.height))
  }

  async load(url: string, look: VrmLook = ORIGINAL_LOOK): Promise<void> {
    const { gltf, vrm } = await loadVrmGltf(url)
    if (this.disposed) {
      // The stage went away while the model downloaded: nothing will ever own it, free it.
      VRMUtils.deepDispose(vrm.scene)
      return
    }
    // A second load replaces the model: free the previous one's GPU resources before it is overwritten.
    if (this.vrm) disposeVrmScene(this.scene, this.vrm)
    this.vrm = vrm
    this.lap = undefined
    this.modelUrl = url
    this.releaseHaruLighting?.()
    this.releaseHaruLighting = undefined
    if (gltf.scene.getObjectsByProperty('name', 'Haru_Blouse').length > 0) {
      this.releaseHaruLighting = mountHaruLighting(this.scene, this.renderer)
    }
    tuneAnimeMaterials(vrm.scene)
    applyFabricDetail(vrm.scene)
    applyHairShine(vrm.scene)
    sharpenTextures(vrm.scene, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()))
    this.wind?.restore()
    this.wind = vrm.springBoneManager ? new SpringWind(vrm.springBoneManager.joints) : undefined
    this.body.attach(vrm)
    this.props.attach(vrm)
    this.katana.attach(vrm)
    this.trucoHand.attach(vrm)
    this.tableHand.attach(vrm)
    this.activity.attach(vrm)
    this.chair.attach(vrm, lapOf(look, url) !== undefined)
    await this.body.loadClips(vrm).catch((error: unknown) => {
      rendererLog.warn('[VrmAvatar] clipes .vrma indisponíveis, só o rig procedural', { error: String(error) })
    })
    // dispose() ran during the clip load: it already freed `this.vrm`, so don't re-attach it to a dead scene.
    if (this.disposed) return
    this.blush.attach(vrm)
    this.applyLook(look)
    vrm.update(0)
    this.scene.add(vrm.scene)
    this.postFx?.trackGlow(vrm.scene)
    this.headwear.attach(vrm)
    this.costume.attach(vrm)
    // Bones only exist to frame against once the model is in the scene — refit now instead of
    // waiting for the next window resize.
    this.wearFestive()
  }

  /** Dressed for a date (`resolveFestiveLook`), or `null` for an ordinary day. `playful`: she plays its emotes by herself. */
  setFestive(date: FestiveDate | null, playful = false): void {
    this.body.setFestiveEmotes(date && playful ? FESTIVE_PLAY[date] : NO_EMOTES)
    if (this.festive === date) return
    this.festive = date
    this.wearFestive()
  }

  /** The frame makes room for the hat, so it is measured again with it on. */
  private wearFestive(): void {
    this.headwear.dress(this.festive)
    this.costume.dress(this.festive)
    const frame = this.modelFrame()
    if (!frame) return
    // Bounds of a skinned mesh are cached on first use, so this is the rest pose even in the middle of a dance.
    this.headHeight = Math.max(MIN_HEAD_HEIGHT, frame.bounds.max.y - frame.head.y)
    this.fit()
  }

  /** World bounds of the loaded model and what she wears (no props, lights or stage dressing) plus its head
   * position, for showcase framing; null before load. */
  modelFrame(): { bounds: THREE.Box3; head: THREE.Vector3 } | null {
    if (!this.vrm) return null
    const bounds = visibleBounds(this.vrm.scene)
    if (this.headwear.object) bounds.expandByObject(this.headwear.object)
    const headNode = this.vrm.humanoid?.getRawBoneNode('head')
    const head = headNode ? headNode.getWorldPosition(new THREE.Vector3()) : bounds.getCenter(new THREE.Vector3())
    return { bounds, head }
  }

  applyLook(look: VrmLook): void {
    this.costume.undress()
    applyLookTints(this.vrm?.scene, look)
    this.ownLap = lapOf(look, this.modelUrl)
    this.fitHandsToClothes()
    this.headwear.outfitChanged()
  }

  /** Her hands rest higher on a thick skirt; told only when she changes clothes. */
  private fitHandsToClothes(): void {
    const lap = this.costume.lap ?? this.ownLap
    if (!this.vrm || this.lap?.now === lap) return
    this.lap = { now: lap }
    this.body.wear(this.vrm, lap)
  }

  setLipSyncSources(volume?: NumberRef, vowels?: VowelsRef): void {
    this.volumeRef = volume
    this.vowelsRef = vowels
  }

  /** E2E-only: writes straight into the same refs the audio analyser drives, to prove the
   * volume/vowels → viseme → blend-shape path end to end without real TTS audio (off in E2E). */
  driveLipSyncForTest(volume: number, vowels: VowelWeightsLike): void {
    if (this.volumeRef) this.volumeRef.current = volume
    if (this.vowelsRef) this.vowelsRef.current = vowels
  }

  reactToPoke(): void {
    const roll = Math.random()
    if (this.coding !== 'off' || roll < 0.35) this.body.nod()
    else if (roll < 0.7) this.body.jump()
    else this.playAction('shy')
  }

  // Distinct from reactToPoke(): always the same pose, never a random one. 'shy' already gives a
  // small head-tilt (vrm-body-poses.ts POSES.shy: headX/headZ) plus a happy-preset expression whose
  // intensity closes the eyes (see EYES_BUSY_THRESHOLD in vrm-blink.ts).
  reactToHeadPat(): void {
    this.setExpression('shy', 1)
  }

  setExpression(name: string, intensity = 1, cued = false): void {
    this.expression = expressionPreset(name)
    this.expressionName = name
    this.cuedFace = cued
    this.expressionIntensity = clamp01(intensity, 1)
    this.body.setManner(this.tone, this.energy)
    // While she thinks, the posture holds the hand at the chin for as long as it takes.
    if (intensity < 0.5 || (name === 'thinking' && this.phase === 'thinking')) return
    const action = bodyActionForExpression(name)
    // At the desk only her face reacts: the agent's progress cues would pull her off the chair every few seconds.
    if (!action || this.coding !== 'off') return
    if (this.action.yieldsTo(cued)) {
      this.playAction(action)
      this.action.cued = cued
    } else {
      // Tool already told the LLM it succeeded; without this the miss looks like a flaky no-op.
      rendererLog.debug('[VrmAvatar] pose descartada, ação em andamento', {
        action,
        remaining: this.action.remaining,
      })
    }
  }

  setConversation(phase: ConversationPhase, tone: SpeechTone): void {
    this.phase = phase
    this.tone = tone
    this.body.setConversation(phase)
    this.body.setManner(tone, this.energy)
  }

  setMood(mood: AvatarMood): void {
    this.mood = mood
    this.body.setMood(mood)
    this.body.setManner(this.tone, this.energy)
  }

  /** No emotion on her face but the one of her mood. Thinking keeps its own blank look. */
  private get atRest(): boolean {
    return this.expression === 'neutral' && this.expressionName !== 'thinking'
  }

  private get energy(): number {
    return this.atRest ? MOOD_MANNERS[this.mood].energy : speechEnergy(this.expression)
  }

  setSpeaking(speaking: boolean): void {
    this.speaking = speaking
  }

  /** `from`: seconds into the action to join it at; one already on stage and in step just goes on. */
  playAction(name: string, from = 0, spontaneous = false): void {
    if (from > 0 && this.action.isPlaying(name) && from - this.action.elapsed < IN_STEP_SEC) return
    if (this.action.start(name, spontaneous, from)) this.body.play(name, from)
    else rendererLog.warn('[VrmAvatar] ação recusada, nome desconhecido', { name })
  }

  setCursorTarget(x: number, y: number): void {
    this.body.setCursorTarget(x, y)
  }

  /** Plano de render (supersampling/MSAA) e bloom acompanham a qualidade: foco, bateria, jogo. */
  setQuality(quality: EffectQuality): void {
    this.postFx?.setQuality(quality)
  }

  setPostFx(enabled: boolean): void {
    this.postFxEnabled = enabled
  }

  /** Reduced motion: moves still play, but effects (the senbonzakura petal storm) shrink to a hint. */
  setReducedMotion(reduced: boolean): void {
    this.katana.setReducedMotion(reduced)
    this.props.setReducedMotion(reduced)
    this.activity.setReducedMotion(reduced)
  }

  /** 0..1 (`windStrengthFromConfig`): wind in the hair, skirt and ribbons, and on the petals. */
  setWind(strength: number): void {
    this.windStrength = strength
  }

  /** Truco table open: she holds this many cards until told 0. */
  setHeldCards(count: number): void {
    this.trucoHand.setCount(count)
  }

  /** Mini-game open: the pen or the racket stays in her hand until told `null`. */
  keepTool(tool: AvatarTableTool | null): void {
    this.tableHand.keep(tool)
  }

  /** One play: she writes her mark, hits the ball, moves a piece or puts a card down. */
  moveTool(tool: AvatarTableTool): void {
    this.tableHand.move(tool)
  }

  /** What she is working on now (`activityObjectFor`): she holds the object that goes with it. */
  setActivity(object: ActivityObject | null): void {
    this.doing = object
  }

  /** This frame's music beat (`sampleMusicBeat`); `NO_BEAT` keeps her still. */
  setBeat(beat: BeatSample): void {
    this.beat = beat
  }

  /** Debug bridge: holds one of the long idle states now (it still yields to speech and gestures). */
  playIdleState(name: string): boolean {
    if (!(IDLE_STATES as readonly string[]).includes(name)) return false
    this.body.playIdleState(name as IdleState)
    return true
  }

  /** Skin stage: long idle states show up within seconds instead of after a quiet spell. */
  setShowcase(showcase: boolean): void {
    this.body.setShowcase(showcase)
  }

  /** Backgrounded/reduced-motion windows keep breathing sway but skip autonomous idle poses. */
  setIdleEnabled(enabled: boolean): void {
    this.idleEnabled = enabled
  }

  /** At the desk while a coding agent works for her (ACP); it stops typing when the agent waits for the owner. */
  setCoding(state: AcpDeskState): void {
    this.coding = state
    this.body.desk.waiting = state === 'waiting'
    this.body.desk.studying = state === 'studying'
  }

  /** Whether this point of the canvas (-1..1, y up) is on the laptop she codes on. */
  laptopAt(x: number, y: number): boolean {
    this.pointer.setFromCamera(new THREE.Vector2(x, y), this.camera)
    return this.codingDesk.laptopUnder(this.pointer)
  }

  /** A move the owner picks gets her up from the desk; she goes back to it once it ends. */
  private get atDesk(): boolean {
    return this.coding !== 'off' && !this.headOnly && (this.action.remaining <= 0 || this.action.isPlaying('sitting'))
  }

  update(dt: number): void {
    const vrm = this.vrm
    if (!vrm) return
    dt = frameDelta(dt)
    // Lip-sync sources are pulled here, not pushed per frame by the component, so both backends share one ref.
    if (this.volumeRef) this.mouthOpen = clamp01(this.volumeRef.current, 0)
    if (this.vowelsRef) this.vowels = this.vowelsRef.current
    this.elapsed += dt
    this.updateExpressions(vrm, dt)
    const cheering = this.cheer.advance(dt, this.beat)
    this.activity.want(this.doing ?? (cheering ? 'lightstick' : null))
    const playing = this.trucoHand.holding || this.tableHand.holding
    this.body.setHandsBusy(playing || this.activity.holding)
    this.body.desk.wanted = this.atDesk
    this.body.update(vrm, dt, this.elapsed, this.action, this.speaking, this.mouthOpen, this.idleEnabled)
    applyBeat(vrm, this.beat)
    // The grip bends the arms onto the hilt on the normalized rig, so it must land before the copy.
    this.katana.hold(this.action.name, this.action.progress)
    // What she plays with wins the arms: the object of her work waits until the table closes.
    this.activity.hold(dt, this.body.gesturing || this.props.busy || playing)
    this.trucoHand.hold(dt, this.body.gesturing || this.props.busy)
    // Between a laptop and its desk there is no room to play: the tool waits until she gets up.
    this.tableHand.hold(dt, this.body.gesturing, this.props.busy || this.body.desk.busy)
    this.chair.update(dt, this.action, this.props.seat ? 0 : this.body.seated, this.atDesk)
    windInto(this.windNow, this.elapsed, this.windStrength)
    this.props.addWind(this.windNow)
    this.wind?.apply(this.windNow)
    stepVrm(vrm, dt)
    if (this.headOnly) this.followHead(vrm, dt)
    else this.headroom.apply(this.camera, this.props.headroom, dt)
    const date = this.dressing.advance(dt, this.action)
    this.headwear.update(dt, date)
    this.costume.update(dt, date)
    this.fitHandsToClothes()
    this.props.update(dt, this.still ? undefined : this.action.name, this.action.progress, this.action.spontaneous)
    this.activity.update()
    this.codingDesk.update(this.elapsed, this.body.desk)
    this.katana.update(dt, this.action.name, this.action.progress, this.windNow)
    this.trucoHand.update()
    this.tableHand.update(dt)
    this.blush.update(blushTarget(this.expressionName, this.action.name, this.action.pulse), dt)
  }

  private updateExpressions(vrm: VRM, dt: number): void {
    const em = vrm.expressionManager
    if (!em) return
    const action = this.action
    action.tick(dt)
    const pulse = this.still ? 0 : action.pulse
    const [face, weight] = this.restingFace(pulse) ?? [this.expression, this.heldIntensity]
    blendPresets(em, face, weight, action.preset, action.name, pulse, dt, this.presetVelocity)
    const acted = this.speaking || this.still ? null : actionFace(action)
    writeVisemes(em, this.mouth.advance(visemeTargets(this.vowels, this.mouthOpen, this.speaking), dt), acted?.mouth)
    if (this.still) {
      em.setValue('blink', 0)
      return
    }
    writeBlink(em, this.blink, action.isPlaying('wink'), dt, this.body.gazeSpeed, this.speaking)
    em.setValue('blink', Math.max(em.getValue('blink') ?? 0, this.restingLids(pulse, dt), acted?.lids ?? 0))
    em.setValue('blinkLeft', action.name === 'wink' ? pulse : 0)
  }

  private get heldIntensity(): number {
    return this.cuedFace && this.action.remaining <= 0
      ? Math.min(this.expressionIntensity, HELD_FACE)
      : this.expressionIntensity
  }

  /** The face of her mood; it steps back while an action shows another one. */
  private restingFace(pulse: number): readonly [string, number] | null {
    const face = this.atRest ? MOOD_MANNERS[this.mood].face : null
    if (!face || pulse === 0 || this.action.preset === face[0]) return face
    return [face[0], face[1] * (1 - pulse)]
  }

  private restingLids(pulse: number, dt: number): number {
    const lids = this.atRest ? (MOOD_MANNERS[this.mood].lids ?? 0) : 0
    return springTo(this.lids, lids * (1 - pulse), LIDS_OMEGA, dt)
  }

  readArmRotations(): ArmPose {
    return this.body.readArmRotations(this.vrm)
  }

  // Debug bridge read: lets E2E prove gaze, blink, mouth and spring physics in the real app.
  readLife(): VrmLifeSnapshot {
    return {
      ...readVrmLife(this.vrm, this.renderer, this.postFxEnabled),
      expression: this.expressionName,
      mood: this.mood,
      beat: this.beat.pulse,
      coding: this.coding !== 'off' && !this.headOnly,
    }
  }

  /** Tells the click-through whether she is under the pointer; right after `render`. */
  probe(now: number): void {
    this.solidProbe ??= new AvatarProbe(this.renderer.getContext() as WebGL2RenderingContext, this.renderer.domElement)
    this.solidProbe.sample(now)
  }

  render(): void {
    if (this.postFxEnabled && this.postFx) this.postFx.render()
    else this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposed = true
    this.solidProbe?.dispose()
    this.wind?.restore()
    this.wind = undefined
    this.postFx?.dispose()
    this.postFx = undefined
    this.releaseHaruLighting?.()
    this.releaseHaruLighting = undefined
    this.blush.dispose()
    this.props.dispose()
    this.codingDesk.dispose()
    this.katana.dispose()
    this.trucoHand.dispose()
    this.tableHand.dispose()
    this.activity.dispose()
    this.chair.dispose()
    this.headwear.dispose()
    this.costume.dispose()
    if (this.vrm) {
      disposeVrmScene(this.scene, this.vrm)
      this.vrm = null
    }
    this.renderer.dispose()
  }
}
