import { GAME_ACTIONS, type VTuberExpression } from '@mika/sdk/contracts'
import { type AvatarMood, MoodShift } from '../../lib/avatar-mood'
import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import type { AvatarEngine, AvatarEngineCapabilities, NumberRef, VowelsRef } from './avatar-engine'
import { SpriteStance } from './sprite-stance'

/**
 * Backend sprite: uma imagem só (pixel art ou anime 2D) animada por transform.
 * Sem rig de corpo — a capacidade ausente é declarada, não silenciada (specs/12-avatar-render.md).
 * O estado é puro e o relógio entra por parâmetro: `frame(nowMs)` é testável sem navegador.
 */

export function isSpriteModelPath(path: string | null | undefined): boolean {
  return typeof path === 'string' && /^sprite\/[\w-]+\.(webp|png)$/i.test(path.trim())
}

/** Ações nomeadas que o sprite sabe encenar por transform (balanço, salto, reverência…). */
export const SPRITE_ACTIONS = [
  'wave',
  'bounce',
  'bow',
  'heart',
  'peace',
  'cheer',
  'celebrate',
  'tada',
  'victory',
  'clap',
  'thumbs-up',
  'nod',
  'shakehead',
  'shrug',
  'thinking',
  'shy',
  'laugh',
  'sigh',
  'stretch',
  'presenting',
  'point',
  'salute',
  'beckon',
  'curious',
  'groove',
  'fist-pump',
  'facepalm',
  'throw-tomato',
  'senbonzakura',
  'six-seven',
  'floss',
  'orange-justice',
  'dab',
  'robot',
  'disco',
  'air-guitar',
  'snowball',
  'pie',
  'water-balloon',
  'paint-splash',
  'glass-punch',
  'energy-blast',
  'fireball',
  'card-throw',
  'confetti-cannon',
  'blow-kiss',
  'soap-bubbles',
  'sparkler',
  'open-gift',
  'balloons',
  'toast',
  'offer-rose',
  'magic-wand',
  'lightning-call',
  'crystal-ball',
  'juggle',
  'coin-flip',
  'level-up',
  'sing',
  'umbrella',
  'ramen',
  'ice-cream',
  'popcorn',
  'birthday-cake',
  'hot-cocoa',
  'boba',
  'watermelon',
  'pizza',
  'gaming',
  'basketball',
  'yo-yo',
  'paper-plane',
  'cupid',
  'magic-cube',
  'pom-poms',
  'gg-sign',
  'photo',
  'light-sword',
  'maracas',
  'folding-fan',
  'sky-lantern',
  'butterfly',
  'plush-hug',
  'grow-flower',
  'santa-gift',
  'christmas-tree',
  'fireworks',
  'countdown',
  'easter-egg',
  'egg-hunt',
  'love-letter',
  'chocolate-box',
  'carnival',
  'tambourine',
  'fishing-game',
  'bonfire',
  'pumpkin',
  'ghost',
  'd20',
  'potion',
  'alarm-clock',
  'shower',
  'brush-teeth',
  'comb-hair',
  'hair-dryer',
  'lipstick',
  'perfume',
  'toaster',
  'sweep',
  'vacuum',
  'wash-dishes',
  'ironing',
  'hang-laundry',
  'clean-window',
  'pancake',
  'chop-veggies',
  'order-delivery',
  'hail-taxi',
  'drive-car',
  'bus-ride',
  'shopping-bags',
  'selfie',
  'phone-call',
  'fighter-jet',
  'tummy-ache',
  'sneeze',
  'drink-water',
  'dumbbells',
  'jump-rope',
  'painting',
  'pet-cat',
  'knitting',
  'feel-cold',
  'feel-hot',
  'gale',
  'snow-day',
  'wake-up',
  'nap',
  'bedtime',
  'water-glass',
  'study',
  'open-fridge',
  'coxinha',
  'pastel',
  'sugarcane-juice',
  'pamonha',
  'brigadeiro',
  'cheese-bread',
  'chimarrao',
  'cafezinho',
  'junina-dress',
  'quadrilha',
  'bonfire-dance',
  'pray',
  'dentist-fear',
  'football',
  'kite',
  'berimbau',
  ...GAME_ACTIONS,
  'midnight',
] as const

/** Danças: o sprite balança de um lado para o outro no compasso, por mais tempo que um gesto. */
const SPRITE_DANCES = new Set(['six-seven', 'floss', 'orange-justice', 'groove', 'dab', 'robot', 'disco', 'air-guitar'])
const GESTURE_MS = 1400
const DANCE_MS = 4800

export interface SpriteFrame {
  /** Deslocamento horizontal em px CSS. */
  x: number
  /** Deslocamento vertical em px CSS (negativo = sobe). */
  y: number
  /** Rotação em graus. */
  rotate: number
  scaleX: number
  scaleY: number
}

const REST: SpriteFrame = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 }

/** Famílias de movimento por expressão: toda expressão do vocabulário cai numa família visível. */
type Mood = 'bright' | 'droop' | 'tense' | 'pop' | 'sleepy' | 'tilt' | 'shrink' | 'pulse' | 'calm'

const MOOD: Record<string, Mood> = {
  happy: 'bright',
  laugh: 'bright',
  excited: 'bright',
  celebrate: 'bright',
  cheer: 'bright',
  victory: 'bright',
  tada: 'bright',
  bounce: 'bright',
  groove: 'bright',
  'fist-pump': 'bright',
  clap: 'bright',
  'thumbs-up': 'bright',
  peace: 'bright',
  '22': 'bright',
  wave: 'bright',
  presenting: 'bright',
  point: 'bright',
  salute: 'bright',
  beckon: 'bright',
  'six-seven': 'bright',
  floss: 'bright',
  'orange-justice': 'bright',
  dab: 'bright',
  robot: 'bright',
  disco: 'bright',
  'air-guitar': 'bright',
  snowball: 'bright',
  pie: 'bright',
  'water-balloon': 'bright',
  'paint-splash': 'bright',
  'glass-punch': 'tense',
  'energy-blast': 'tense',
  fireball: 'tense',
  'card-throw': 'bright',
  'confetti-cannon': 'bright',
  'blow-kiss': 'bright',
  'soap-bubbles': 'calm',
  sparkler: 'bright',
  'open-gift': 'bright',
  balloons: 'bright',
  toast: 'bright',
  'offer-rose': 'bright',
  'magic-wand': 'bright',
  'lightning-call': 'tense',
  'crystal-ball': 'tilt',
  juggle: 'tilt',
  'coin-flip': 'bright',
  'level-up': 'bright',
  sing: 'bright',
  umbrella: 'calm',
  ramen: 'bright',
  'ice-cream': 'bright',
  popcorn: 'bright',
  'birthday-cake': 'bright',
  'hot-cocoa': 'calm',
  boba: 'calm',
  watermelon: 'bright',
  pizza: 'bright',
  gaming: 'tilt',
  basketball: 'bright',
  'yo-yo': 'tilt',
  'paper-plane': 'bright',
  cupid: 'bright',
  'magic-cube': 'tilt',
  'pom-poms': 'bright',
  'gg-sign': 'bright',
  photo: 'bright',
  'light-sword': 'tense',
  maracas: 'bright',
  'folding-fan': 'shrink',
  'sky-lantern': 'calm',
  butterfly: 'calm',
  'plush-hug': 'shrink',
  'grow-flower': 'calm',
  'santa-gift': 'pulse',
  'christmas-tree': 'bright',
  fireworks: 'pulse',
  countdown: 'pulse',
  'easter-egg': 'pulse',
  'egg-hunt': 'bright',
  'love-letter': 'shrink',
  'chocolate-box': 'bright',
  carnival: 'pulse',
  tambourine: 'pulse',
  'fishing-game': 'bright',
  bonfire: 'bright',
  pumpkin: 'pulse',
  ghost: 'pulse',
  d20: 'pulse',
  potion: 'bright',
  'alarm-clock': 'calm',
  shower: 'bright',
  'brush-teeth': 'bright',
  'comb-hair': 'calm',
  'hair-dryer': 'bright',
  lipstick: 'shrink',
  perfume: 'calm',
  toaster: 'pulse',
  sweep: 'bright',
  vacuum: 'bright',
  'wash-dishes': 'bright',
  ironing: 'calm',
  'hang-laundry': 'calm',
  'clean-window': 'bright',
  pancake: 'pulse',
  'chop-veggies': 'bright',
  'order-delivery': 'pulse',
  'hail-taxi': 'tilt',
  'drive-car': 'tilt',
  'bus-ride': 'tilt',
  'shopping-bags': 'bright',
  selfie: 'bright',
  'phone-call': 'calm',
  'fighter-jet': 'tense',
  'tummy-ache': 'shrink',
  sneeze: 'pulse',
  'drink-water': 'bright',
  dumbbells: 'tense',
  'jump-rope': 'pulse',
  painting: 'calm',
  'pet-cat': 'calm',
  knitting: 'calm',
  'feel-cold': 'shrink',
  'feel-hot': 'calm',
  gale: 'tilt',
  'snow-day': 'bright',
  'wake-up': 'bright',
  nap: 'sleepy',
  bedtime: 'sleepy',
  'water-glass': 'bright',
  study: 'calm',
  'open-fridge': 'pulse',
  coxinha: 'bright',
  pastel: 'bright',
  'sugarcane-juice': 'bright',
  pamonha: 'bright',
  brigadeiro: 'pulse',
  'cheese-bread': 'bright',
  chimarrao: 'bright',
  cafezinho: 'bright',
  'junina-dress': 'pulse',
  quadrilha: 'pulse',
  'bonfire-dance': 'pulse',
  pray: 'shrink',
  'dentist-fear': 'shrink',
  football: 'pulse',
  kite: 'bright',
  berimbau: 'pulse',
  ...Object.fromEntries(GAME_ACTIONS.map((game) => [game, 'pulse' as const])),
  midnight: 'pulse',
  senbonzakura: 'bright',
  drink: 'bright',
  'throw-tomato': 'bright',
  heart: 'pulse',
  love: 'pulse',
  sad: 'droop',
  sigh: 'droop',
  slump: 'droop',
  bored: 'droop',
  angry: 'tense',
  evil: 'tense',
  serious: 'tense',
  disgusted: 'tense',
  determined: 'tense',
  pout: 'tense',
  facepalm: 'tense',
  rage: 'tense',
  smug: 'tilt',
  surprised: 'pop',
  panic: 'pop',
  scared: 'pop',
  confused: 'pop',
  gasp: 'pop',
  sleep: 'sleepy',
  tired: 'sleepy',
  sleepy: 'sleepy',
  relaxed: 'sleepy',
  doze: 'sleepy',
  yawn: 'sleepy',
  sitting: 'sleepy',
  reading: 'tilt',
  thinking: 'tilt',
  curious: 'tilt',
  whisper: 'tilt',
  wink: 'tilt',
  focus: 'tilt',
  shy: 'shrink',
  embarrassed: 'shrink',
  neutral: 'calm',
  nod: 'calm',
  shakehead: 'calm',
  headshake: 'calm',
  shrug: 'calm',
  bow: 'calm',
  stretch: 'calm',
}

/** At rest, a softer version of the same motions says what mood she is in, and one gesture marks the turn into it. */
const RESTING: Readonly<Record<AvatarMood, { motion: Mood; amount: number; shift: string | null }>> = {
  neutral: { motion: 'calm', amount: 0, shift: null },
  excited: { motion: 'bright', amount: 0.7, shift: 'groove' },
  happy: { motion: 'bright', amount: 0.4, shift: 'bounce' },
  content: { motion: 'sleepy', amount: 0.4, shift: 'nod' },
  // Not `tense`: its shake is fine for one line, not for minutes.
  tense: { motion: 'tilt', amount: -0.6, shift: 'shakehead' },
  bored: { motion: 'sleepy', amount: 0.9, shift: 'sigh' },
  sad: { motion: 'droop', amount: 0.8, shift: 'sigh' },
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** Pulso 0→1→0 com decaimento, para poke/head-pat/ação. */
const pulse = (ageMs: number, lifeMs: number) =>
  ageMs < 0 || ageMs > lifeMs ? 0 : Math.sin((ageMs / lifeMs) * Math.PI)

export class SpriteEngine implements AvatarEngine {
  readonly capabilities: AvatarEngineCapabilities = { bodyRig: false, namedActions: true }

  private expression: VTuberExpression = 'neutral'
  private intensity = 1
  private speaking = false
  private readonly stance = new SpriteStance()
  private readonly shift = new MoodShift()
  private phase: ConversationPhase = 'idle'
  private mood: AvatarMood = 'neutral'
  private lastMs: number | null = null
  private volume?: NumberRef
  private cursorX = 0
  private wind = 0
  private action: { name: string; startedAt: number } | null = null
  private pokeAt = Number.NEGATIVE_INFINITY
  private headPatAt = Number.NEGATIVE_INFINITY
  private disposed = false

  setLipSyncSources(volume?: NumberRef, _vowels?: VowelsRef): void {
    this.volume = volume
  }

  setExpression(expression: VTuberExpression, intensity = 1, cued = false): void {
    this.expression = expression
    this.intensity = clamp01(intensity)
    if (cued) this.playAction(expression)
  }

  setSpeaking(speaking: boolean): void {
    this.speaking = speaking
  }

  setConversation(phase: ConversationPhase, tone: SpeechTone): void {
    this.phase = phase
    this.stance.set(phase, tone)
  }

  setMood(mood: AvatarMood): void {
    this.mood = mood
    this.shift.set(mood)
  }

  playAction(name: string, nowMs = performance.now()): void {
    if ((SPRITE_ACTIONS as readonly string[]).includes(name)) this.action = { name, startedAt: nowMs }
  }

  setCursorTarget(x: number, _y: number): void {
    this.cursorX = Math.min(1, Math.max(-1, x))
  }

  reactToPoke(nowMs = performance.now()): void {
    this.pokeAt = nowMs
  }

  reactToHeadPat(nowMs = performance.now()): void {
    this.headPatAt = nowMs
  }

  setWind(strength: number): void {
    this.wind = clamp01(strength)
  }

  dispose(): void {
    this.disposed = true
  }

  /** Transform do sprite neste instante: respiração, humor, fala, piscada e reações somados. */
  frame(nowMs: number): SpriteFrame {
    if (this.disposed) return { ...REST }
    const t = nowMs / 1000
    const f: SpriteFrame = { ...REST }
    // Respiração + balanço ocioso; vento alarga o balanço como no cabelo do VRM.
    f.y += Math.sin(t * 1.6) * 3
    f.x += Math.sin(t * 0.7) * (2 + this.wind * 7) + this.cursorX * 6
    f.rotate += Math.sin(t * 0.9) * (0.6 + this.wind * 1.8) + this.cursorX * 1.6
    this.turnMood(nowMs)
    this.applyMood(f, t)
    this.stance.apply(f, nowMs)
    // Fala: o RMS real do TTS vira bounce (sem boca desenhada, o corpo inteiro acompanha).
    if (this.speaking) {
      const volume = clamp01(this.volume?.current ?? 0)
      f.y -= volume * 9
      f.scaleY += volume * 0.015
    }
    // Piscada: achata de leve a cada ~3,7 s por ~140 ms — sprite de imagem única não tem pálpebra.
    const blinkPhase = nowMs % 3700
    if (blinkPhase < 140) f.scaleY -= 0.02 * Math.sin((blinkPhase / 140) * Math.PI)
    f.rotate += pulse(nowMs - this.pokeAt, 700) * 3.2
    f.y += pulse(nowMs - this.headPatAt, 900) * 5
    f.scaleY -= pulse(nowMs - this.headPatAt, 900) * 0.015
    this.applyAction(f, nowMs)
    return f
  }

  private turnMood(nowMs: number): void {
    const dt = this.lastMs === null ? 0 : (nowMs - this.lastMs) / 1000
    this.lastMs = nowMs
    const turned = this.shift.tick(dt, this.phase === 'idle' && !this.speaking && !this.action)
    const shift = turned && RESTING[turned].shift
    if (shift) this.playAction(shift, nowMs)
  }

  private applyMood(f: SpriteFrame, t: number): void {
    const resting = this.expression === 'neutral' ? RESTING[this.mood] : null
    const mood = resting?.motion ?? MOOD[this.expression] ?? 'calm'
    const amp = resting?.amount ?? 0.4 + 0.6 * this.intensity
    if (mood === 'bright') f.y -= (2 + Math.abs(Math.sin(t * 3.2)) * 4) * amp
    else if (mood === 'droop') {
      f.y += 5 * amp
      f.rotate += 1.2 * amp
      f.scaleY -= 0.012 * amp
    } else if (mood === 'tense') {
      f.x += Math.sin(t * 26) * 1.1 * amp
      f.rotate -= amp
    } else if (mood === 'pop') {
      f.y -= 4 * amp
      f.scaleX += 0.02 * amp
      f.scaleY += 0.02 * amp
    } else if (mood === 'sleepy') {
      f.y += 3 * amp
      f.rotate += Math.sin(t * 0.8) * 1.6 * amp
      f.scaleY -= 0.01 * amp
    } else if (mood === 'tilt') f.rotate += 2.4 * amp
    else if (mood === 'shrink') {
      f.y += 3 * amp
      f.scaleX -= 0.02 * amp
      f.scaleY -= 0.02 * amp
      f.rotate += 1.4 * amp
    } else if (mood === 'pulse') {
      const s = 0.025 * amp * (0.5 + 0.5 * Math.sin(t * 4))
      f.scaleX += s
      f.scaleY += s
    }
  }

  private applyAction(f: SpriteFrame, nowMs: number): void {
    if (!this.action) return
    const age = nowMs - this.action.startedAt
    const dancing = SPRITE_DANCES.has(this.action.name)
    const life = dancing ? DANCE_MS : GESTURE_MS
    const p = pulse(age, life)
    if (p === 0 && age > life) {
      this.action = null
      return
    }
    if (dancing) {
      f.rotate += Math.sin(age / 150) * 6 * p
      f.x += Math.sin(age / 150) * 14 * p
      f.y -= Math.abs(Math.sin(age / 150)) * 8 * p
      return
    }
    const name = this.action.name
    if (name === 'wave' || name === 'beckon') f.rotate += Math.sin(age / 90) * 3.4 * p
    else if (name === 'bow') {
      f.rotate += 4 * p
      f.y += 6 * p
    } else if (name === 'nod') f.y += Math.abs(Math.sin(age / 130)) * 5 * p
    else if (name === 'shakehead') f.x += Math.sin(age / 80) * 5 * p
    else if (name === 'heart' || name === 'shy') {
      f.scaleX += 0.03 * p
      f.scaleY += 0.03 * p
    } else f.y -= Math.abs(Math.sin(age / 150)) * 10 * p
  }
}
