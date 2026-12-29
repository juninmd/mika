/** Coreografia VRM: preparação, pose legível, movimento secundário e acomodação. */
import { VRM_BODY_ACTIONS, type VrmBodyAction } from '@mika/sdk/contracts'

export { VRM_BODY_ACTIONS, type VrmBodyAction }

import { type EmoteMove, trackPerformance } from './emotes/emote-track'
import { EMOTES } from './emotes/emotes'
import { NEW_PERFORMANCES, type Performance } from './vrm-body-moves'
import { POSES } from './vrm-body-poses'
import { DANCE_MOVES } from './vrm-dance-moves'
import { addHoldSway, coupleBody, jointLag, overshoot } from './vrm-gesture-life'
import { easePose, swell } from './vrm-keyframes'
import type { Stroll } from './vrm-walk'

export { easePose }

/** Radianos no humanoide normalizado; dedos usam flexão proporcional (0..1). */
export interface ArmPose {
  leftUpperArm: number
  rightUpperArm: number
  leftLowerArm: number
  rightLowerArm: number
  leftLowerArmY: number
  rightLowerArmY: number
  leftUpperArmX: number
  leftUpperArmY: number
  rightUpperArmX: number
  rightUpperArmY: number
  leftLowerArmX: number
  leftHandZ: number
  leftHandY: number
  rightLowerArmX: number
  rightHandZ: number
  rightHandY: number
  leftHandX: number
  rightHandX: number
  leftGrip: number
  rightGrip: number
  leftPeace: number
  rightPeace: number
  /** Polegar direito estendido sobre o punho fechado (joinha), 0..1. */
  rightThumb: number
  heart: number
  chestX: number
  spineZ: number
  /** Giro do tronco: positivo leva o ombro direito para a frente. */
  spineY: number
  /** Ombros: positivo sobe. */
  leftShoulder: number
  rightShoulder: number
  headX: number
  headY: number
  headZ: number
  leftUpperLegX: number
  rightUpperLegX: number
  leftLowerLegX: number
  rightLowerLegX: number
  hipsY: number
}

export const ARM_REST: ArmPose = {
  leftUpperArm: -1.45,
  rightUpperArm: 1.47,
  leftLowerArm: 0.08,
  rightLowerArm: -0.12,
  leftLowerArmY: -0.38,
  rightLowerArmY: 0.42,
  leftUpperArmX: -0.26,
  leftUpperArmY: 0,
  rightUpperArmX: -0.28,
  rightUpperArmY: 0,
  leftLowerArmX: 0,
  leftHandZ: 0.18,
  leftHandY: 0,
  rightLowerArmX: 0,
  rightHandZ: -0.18,
  rightHandY: 0,
  leftHandX: 0.07,
  rightHandX: 0.09,
  leftGrip: 0.27,
  rightGrip: 0.29,
  leftPeace: 0,
  rightPeace: 0,
  rightThumb: 0,
  heart: 0,
  chestX: -0.015,
  spineZ: -0.13,
  spineY: 0,
  leftShoulder: 0,
  rightShoulder: 0,
  headX: 0.005,
  headY: 0,
  headZ: 0.07,
  leftUpperLegX: 0,
  // Weight on the left leg, right knee eased: two locked knees read as a mannequin.
  rightUpperLegX: -0.06,
  leftLowerLegX: 0,
  rightLowerLegX: 0.16,
  hipsY: 0,
}

type EmoteName = keyof typeof EMOTES
const fromEmotes = <T>(read: (emote: EmoteMove) => T) =>
  Object.fromEntries(Object.entries(EMOTES).map(([name, emote]) => [name, read(emote)])) as Record<EmoteName, T>

export const BODY_ACTION_SECONDS: Readonly<Record<VrmBodyAction, number>> = {
  wave: 3.2,
  shrug: 2.6,
  cheer: 3,
  shy: 3.6,
  thinking: 4.2,
  laugh: 3.4,
  bow: 3.4,
  stretch: 4.6,
  presenting: 3.8,
  peace: 3,
  '22': 3.4,
  heart: 3.8,
  victory: 3.2,
  pout: 3.4,
  facepalm: 3.5,
  smug: 3.2,
  surprised: 2.8,
  sigh: 3.2,
  beckon: 2.8,
  curious: 3.2,
  salute: 2.8,
  whisper: 3.0,
  celebrate: 3.4,
  relaxed: 3.8,
  reading: 5.0,
  sitting: 8,
  point: 3.0,
  'six-seven': 4.8,
  floss: 4.8,
  'orange-justice': 5.2,
  yawn: 4,
  drink: 4.6,
  'throw-tomato': 3.2,
  senbonzakura: 5,
  clap: 3.4,
  'thumbs-up': 2.8,
  headshake: 3.2,
  bounce: 3,
  slump: 4,
  focus: 4.5,
  groove: 4.6,
  doze: 6.5,
  'fist-pump': 3.4,
  gasp: 3.6,
  rage: 3,
  tada: 3,
  dab: 3.2,
  robot: 5.6,
  disco: 5,
  'air-guitar': 4.8,
  ...fromEmotes((emote) => emote.seconds),
}

export function isVrmBodyAction(name: string): name is VrmBodyAction {
  return (VRM_BODY_ACTIONS as readonly string[]).includes(name)
}

const POSE_KEYS = Object.keys(ARM_REST) as (keyof ArmPose)[]

/** Escreve em `out` (sem alocar) a mistura de `from` para `to`. */
function blendInto(out: ArmPose, from: ArmPose, to: ArmPose, amount: number): void {
  for (const key of POSE_KEYS) out[key] = from[key] + (to[key] - from[key]) * amount
}

interface PoseChannel {
  key: keyof ArmPose
  offset: number
  delay: number
  /** Finger channels are 0..1 amounts: they close, they don't swing past. */
  swings: boolean
}

// Resolved once: the per-frame loop only walks these, no `Object.entries` or regex per frame.
const POSE_CHANNELS = {} as Record<VrmBodyAction, readonly PoseChannel[]>
for (const action of VRM_BODY_ACTIONS) {
  POSE_CHANNELS[action] = (Object.entries(POSES[action]) as [keyof ArmPose, number][]).map(([key, target]) => ({
    key,
    offset: target - ARM_REST[key],
    delay: jointLag(key),
    swings: !/Grip|Peace|Thumb|heart|hipsY|Leg/.test(key),
  }))
}

/** The longest gesture that still comes in and out as a share of itself; past it, she takes as long as this one. */
const LONGEST_EASE_SEC = 7
/** How many of those fit in the action: 1 for every gesture but the minute-long ones and the game scenes. */
export const actionPace = (action: VrmBodyAction): number => {
  const emote: EmoteMove | undefined = EMOTES[action as EmoteName]
  return Math.max(1, BODY_ACTION_SECONDS[action] / (emote?.ease ?? LONGEST_EASE_SEC))
}

/** Envelope com tempo para ler a pose; `delay` é o atraso da junta (`jointLag`). */
function envelope(progress: number, delay = 0, pace = 1): number {
  const leaving = 1 - (1 - progress) * pace
  return easePose((progress * pace - 0.09 - delay) / 0.22) * (1 - easePose((leaving - 0.7 - delay) / (0.3 - delay)))
}

// Startle tremor: two close, non-multiple frequencies beat against each other instead of a clean
// sine, reading as a shaky flinch — the body counterpart of Live2D's `shiverVal`.
function addSurprisedTremor(pose: ArmPose, progress: number, amount: number): void {
  const phase = Math.max(0, progress - 0.3) * Math.PI * 8
  const tremor = amount * swell(progress)
  pose.headX += Math.sin(phase * 2.4) * 0.035 * tremor
  pose.headZ += Math.sin(phase * 3.1 + 0.6) * 0.03 * tremor
  pose.chestX += Math.sin(phase * 2.4) * 0.015 * tremor
}

/** Two sips: head and hand tip back together, then settle while she swallows. */
export function drinkSip(progress: number): number {
  // Meia onda ao quadrado: sobe e desce sem quina, e o gole termina parado.
  return Math.max(0, Math.sin((progress - 0.25) * Math.PI * 4)) ** 2 * envelope(progress)
}

function addDrinkSips(pose: ArmPose, progress: number): void {
  const sip = drinkSip(progress)
  pose.headX -= sip * 0.08
  pose.chestX -= sip * 0.05
  pose.rightLowerArm += sip * 0.15
  pose.rightHandX += sip * 0.4
}

// Wind-up behind the head, then the arm snaps forward past the release and follows through.
function addTomatoThrow(pose: ArmPose, progress: number): void {
  const windup = easePose((progress - 0.06) / 0.22) * (1 - easePose((progress - 0.28) / 0.2))
  pose.rightUpperArm -= windup * 2.3
  pose.rightUpperArmX += windup * 1.8
  pose.rightLowerArm -= windup * 1.5
  pose.rightGrip += windup * 0.8
  pose.chestX -= windup * 0.1
  pose.spineZ += windup * 0.12
  pose.headX -= windup * 0.06
}

// "Chire": once the blade has scattered, the free left hand sends the petals forward.
function addSenbonzakuraCommand(pose: ArmPose, progress: number, amount: number): void {
  const command = easePose((progress - 0.48) / 0.12) * amount
  pose.leftUpperArm += command * 1.25
  pose.leftUpperArmX -= command * 1.1
  pose.leftLowerArm -= command * 0.2
  pose.leftGrip -= command * 0.25
  pose.headY -= command * 0.12
}

const PERFORMANCES: Partial<Record<VrmBodyAction, Performance>> = {
  ...NEW_PERFORMANCES,
  ...DANCE_MOVES,
  ...fromEmotes((emote) => trackPerformance(emote, ARM_REST)),
  drink: addDrinkSips,
  'throw-tomato': addTomatoThrow,
  senbonzakura: addSenbonzakuraCommand,
  surprised: addSurprisedTremor,
}

function addPerformance(pose: ArmPose, action: VrmBodyAction, progress: number): void {
  const amount = envelope(progress, 0, actionPace(action))
  const phase = Math.max(0, progress - 0.3) * Math.PI * 8
  // O balanço rítmico entra devagar: o seno nasce com a velocidade máxima, e o punho arrancava.
  const sway = amount * swell(progress)
  PERFORMANCES[action]?.(pose, progress, amount)
  if (action === 'wave') pose.rightHandZ += Math.sin(phase) * 0.3 * sway
  if (action === 'laugh') {
    pose.leftShoulder += Math.sin(phase * 1.4) * 0.03 * sway
    pose.rightShoulder += Math.sin(phase * 1.4) * 0.03 * sway
    pose.chestX += Math.sin(phase * 1.4) * 0.025 * sway
    pose.headX += Math.sin(phase * 1.4 - 0.45) * 0.04 * sway
  }
  if (action === 'cheer' || action === 'victory') pose.rightLowerArm += Math.sin(phase) * 0.15 * sway
  if (action === 'celebrate') {
    pose.leftUpperArm += Math.sin(phase) * 0.08 * sway
    pose.rightUpperArm -= Math.sin(phase) * 0.08 * sway
  }
  if (action === 'stretch') pose.spineZ += Math.sin(progress * Math.PI * 2) * 0.07 * amount
  if (action === 'thinking') pose.headY += Math.sin(progress * Math.PI * 2) * 0.06 * amount
  if (action === 'sigh') pose.chestX += Math.sin(progress * Math.PI) * 0.03 * amount
  if (action === 'pout') pose.headY += Math.sin(progress * Math.PI * 1.5) * 0.04 * amount
  if (action === 'smug') pose.spineZ += Math.sin(progress * Math.PI * 2) * 0.03 * amount
  if (action === 'curious') pose.headZ += Math.sin(progress * Math.PI * 1.5) * 0.04 * amount
  if (action === 'whisper') pose.chestX += Math.sin(progress * Math.PI) * 0.02 * amount
  if (action === 'reading') pose.headY += Math.sin(progress * Math.PI * 6) * 0.035 * amount
  if (action === 'sitting') pose.chestX += Math.sin(progress * Math.PI * 1.2) * 0.02 * amount
}

/** Mira do dedo indicador no cursor real — ganho angular por eixo, 0 fora da action 'point'. */
function addPointAim(pose: ArmPose, action: VrmBodyAction, progress: number, cursorX: number, cursorY: number): void {
  if (action !== 'point') return
  const amount = envelope(progress)
  const x = Math.max(-1, Math.min(1, cursorX))
  const y = Math.max(-1, Math.min(1, cursorY))
  pose.rightUpperArm += -x * 0.5 * amount
  pose.rightUpperArmX += y * 0.35 * amount
  pose.rightLowerArmY += y * 0.25 * amount
  pose.headZ -= x * 0.05 * amount
  pose.chestX -= x * 0.04 * amount
}

/** Escreve em `out` a pose da ação no `progress` (0..1); fora do intervalo, o repouso. */
export function armPoseInto(out: ArmPose, action: VrmBodyAction, progress: number, cursorX = 0, cursorY = 0): ArmPose {
  Object.assign(out, ARM_REST)
  if (!Number.isFinite(progress) || progress <= 0 || progress >= 1) return out
  const pace = actionPace(action)
  for (const { key, offset, delay, swings } of POSE_CHANNELS[action]) {
    out[key] += offset * envelope(progress, delay, pace) * (swings ? 1 + overshoot(action, progress, delay) : 1)
  }
  // Pequena inspiração antes do gesto, sem deslocar os pés ou usar escala no esqueleto.
  out.chestX -= Math.sin(Math.min(1, (progress * pace) / 0.24) * Math.PI) ** 2 * 0.018
  addPerformance(out, action, progress)
  addPointAim(out, action, progress, cursorX, cursorY)
  return out
}

export function armPoseFor(action: VrmBodyAction, progress: number, cursorX = 0, cursorY = 0): ArmPose {
  return armPoseInto({ ...ARM_REST }, action, progress, cursorX, cursorY)
}

/** Long enough for an arm overhead to come down without a jerk. */
const RELEASE_SEC = 0.9

/** Toca uma ação por vez; os três buffers são reusados — nenhum objeto novo por quadro. */
export class VrmArmDriver {
  private action: VrmBodyAction | null = null
  private elapsed = 0
  /** Second the action was joined at: one caught halfway still takes its time to reach the pose. */
  private from = 0
  /** Sorteia o miudinho de cada execução: dois acenos seguidos não são o mesmo filme. */
  private take = 0
  /** Seconds since `release`; `null` while the action runs its course. */
  private leaving: number | null = null
  private readonly current: ArmPose = { ...ARM_REST }
  private readonly target: ArmPose = { ...ARM_REST }
  private readonly transitionFrom: ArmPose = { ...ARM_REST }

  /** `from`: seconds into the action to join it at. */
  play(name: string, from = 0): boolean {
    if (!isVrmBodyAction(name)) return false
    Object.assign(this.transitionFrom, this.current)
    this.action = name
    this.leaving = null
    this.elapsed = this.from = from
    this.take += 1
    return true
  }

  /** Cuts the action short: the arms come down from where they are. */
  release(): void {
    if (!this.action || this.leaving !== null) return
    Object.assign(this.transitionFrom, this.current)
    this.leaving = 0
  }

  get playing(): boolean {
    return this.action !== null
  }

  get name(): VrmBodyAction | null {
    return this.action
  }

  /** Which run of a gesture this is. */
  get run(): number {
    return this.take
  }

  /** Where the emote has her now, if it takes her off her spot. */
  get stroll(): Stroll | null {
    if (!this.action || this.leaving !== null) return null
    const emote: EmoteMove | undefined = EMOTES[this.action as EmoteName]
    return emote?.walk?.(Math.min(1, this.elapsed / BODY_ACTION_SECONDS[this.action])) ?? null
  }

  /** Metres the emote has her off the floor now. */
  get leap(): number {
    if (!this.action || this.leaving !== null) return 0
    const emote: EmoteMove | undefined = EMOTES[this.action as EmoteName]
    return emote?.leap?.(Math.min(1, this.elapsed / BODY_ACTION_SECONDS[this.action])) ?? 0
  }

  /** Pose do quadro, ou null sem ação; o objeto devolvido é o buffer interno (só leitura). */
  advance(dt: number, cursorX = 0, cursorY = 0): Readonly<ArmPose> | null {
    const action = this.action
    if (!action) return null
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
    this.elapsed += step
    if (this.leaving !== null) return this.comeDown(this.leaving + step)
    const progress = this.elapsed / BODY_ACTION_SECONDS[action]
    if (progress >= 1) {
      this.action = null
      return Object.assign(this.current, ARM_REST)
    }
    armPoseInto(this.target, action, progress, cursorX, cursorY)
    addHoldSway(this.target, action, this.elapsed + this.take * 23.7, envelope(progress, 0, actionPace(action)))
    coupleBody(this.target)
    blendInto(
      this.current,
      this.transitionFrom,
      this.target,
      easePose((this.elapsed - this.from) / (this.from > 0 ? 1.2 : 0.4)),
    )
    return this.current
  }

  private comeDown(elapsed: number): Readonly<ArmPose> {
    this.leaving = elapsed
    blendInto(this.current, this.transitionFrom, ARM_REST, easePose(elapsed / RELEASE_SEC))
    if (elapsed >= RELEASE_SEC) this.action = null
    return this.current
  }
}
