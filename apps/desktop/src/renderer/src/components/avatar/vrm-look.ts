import { currentModelPath } from '../../../../shared/avatar-model'
import { GAME_FACES } from '../../lib/game-cues'
import { isVrmBodyAction } from './vrm-body-rig'

export function isVrmModelPath(path: string | null | undefined): boolean {
  return typeof path === 'string' && /\.vrm(#.*)?$/i.test(path.trim())
}

export const EXPRESSION_PRESET: Record<string, string> = {
  happy: 'happy',
  laugh: 'happy',
  excited: 'happy',
  love: 'happy',
  wink: 'happy',
  smug: 'happy',
  angry: 'angry',
  evil: 'angry',
  serious: 'angry',
  disgusted: 'angry',
  determined: 'angry',
  sad: 'sad',
  bored: 'relaxed',
  tired: 'relaxed',
  sleep: 'relaxed',
  surprised: 'surprised',
  panic: 'surprised',
  scared: 'surprised',
  shy: 'happy',
  embarrassed: 'happy',
  confused: 'surprised',
  thinking: 'neutral',
  neutral: 'neutral',
}

export const VRM_PRESETS = ['happy', 'angry', 'sad', 'relaxed', 'surprised'] as const

export const VOWEL_PRESET = { a: 'aa', i: 'ih', u: 'ou', e: 'ee', o: 'oh' } as const

// Live2D-generated actions mapped to an equivalent VRM expression pulse until VRM has its own motions.
export const ACTION_EXPRESSION: Record<string, string> = {
  happy: 'happy',
  cheer: 'happy',
  laugh: 'happy',
  wink: 'neutral',
  shy: 'happy',
  angry: 'angry',
  sad: 'sad',
  sleepy: 'relaxed',
  surprised: 'surprised',
  pout: 'angry',
  thinking: 'neutral',
  nod: 'neutral',
  shakehead: 'neutral',
  wave: 'happy',
  shrug: 'neutral',
  bow: 'relaxed',
  stretch: 'relaxed',
  presenting: 'happy',
  peace: 'happy',
  '22': 'happy',
  heart: 'happy',
  victory: 'happy',
  facepalm: 'angry',
  smug: 'happy',
  sigh: 'relaxed',
  beckon: 'happy',
  curious: 'neutral',
  salute: 'happy',
  whisper: 'neutral',
  celebrate: 'happy',
  relaxed: 'relaxed',
  point: 'happy',
  reading: 'neutral',
  sitting: 'relaxed',
  'six-seven': 'happy',
  floss: 'happy',
  'orange-justice': 'happy',
  yawn: 'relaxed',
  drink: 'relaxed',
  'throw-tomato': 'happy',
  senbonzakura: 'relaxed',
  clap: 'happy',
  'thumbs-up': 'happy',
  headshake: 'neutral',
  bounce: 'happy',
  slump: 'sad',
  focus: 'neutral',
  groove: 'happy',
  doze: 'relaxed',
  'fist-pump': 'happy',
  gasp: 'surprised',
  rage: 'angry',
  tada: 'happy',
  dab: 'happy',
  robot: 'neutral',
  disco: 'happy',
  'air-guitar': 'happy',
  snowball: 'happy',
  pie: 'happy',
  'water-balloon': 'happy',
  'paint-splash': 'happy',
  'glass-punch': 'angry',
  'energy-blast': 'angry',
  fireball: 'angry',
  'card-throw': 'happy',
  'confetti-cannon': 'happy',
  'blow-kiss': 'happy',
  'soap-bubbles': 'relaxed',
  sparkler: 'happy',
  'open-gift': 'happy',
  balloons: 'happy',
  toast: 'happy',
  'offer-rose': 'happy',
  'magic-wand': 'happy',
  'lightning-call': 'angry',
  'crystal-ball': 'neutral',
  juggle: 'neutral',
  'coin-flip': 'happy',
  'level-up': 'happy',
  sing: 'happy',
  umbrella: 'relaxed',
  ramen: 'happy',
  'ice-cream': 'happy',
  popcorn: 'happy',
  'birthday-cake': 'happy',
  'hot-cocoa': 'relaxed',
  boba: 'relaxed',
  watermelon: 'happy',
  pizza: 'happy',
  gaming: 'neutral',
  basketball: 'happy',
  'yo-yo': 'happy',
  'paper-plane': 'happy',
  cupid: 'happy',
  'magic-cube': 'neutral',
  'pom-poms': 'happy',
  'gg-sign': 'happy',
  photo: 'happy',
  'light-sword': 'angry',
  maracas: 'happy',
  'folding-fan': 'happy',
  'sky-lantern': 'relaxed',
  butterfly: 'relaxed',
  'plush-hug': 'happy',
  'grow-flower': 'relaxed',
  'santa-gift': 'happy',
  'christmas-tree': 'happy',
  fireworks: 'happy',
  countdown: 'happy',
  'easter-egg': 'surprised',
  'egg-hunt': 'happy',
  'love-letter': 'happy',
  'chocolate-box': 'happy',
  carnival: 'happy',
  tambourine: 'happy',
  'fishing-game': 'happy',
  bonfire: 'happy',
  pumpkin: 'happy',
  ghost: 'surprised',
  d20: 'surprised',
  potion: 'happy',
  'alarm-clock': 'relaxed',
  shower: 'happy',
  'brush-teeth': 'happy',
  'comb-hair': 'relaxed',
  'hair-dryer': 'happy',
  lipstick: 'happy',
  perfume: 'relaxed',
  toaster: 'surprised',
  sweep: 'happy',
  vacuum: 'happy',
  'wash-dishes': 'happy',
  ironing: 'relaxed',
  'hang-laundry': 'happy',
  'clean-window': 'happy',
  pancake: 'surprised',
  'chop-veggies': 'happy',
  'order-delivery': 'happy',
  'hail-taxi': 'happy',
  'drive-car': 'happy',
  'bus-ride': 'relaxed',
  'shopping-bags': 'happy',
  selfie: 'happy',
  'phone-call': 'happy',
  'fighter-jet': 'neutral',
  'tummy-ache': 'sad',
  sneeze: 'surprised',
  'drink-water': 'relaxed',
  dumbbells: 'happy',
  'jump-rope': 'happy',
  painting: 'relaxed',
  'pet-cat': 'happy',
  knitting: 'relaxed',
  'feel-cold': 'sad',
  'feel-hot': 'sad',
  gale: 'surprised',
  'snow-day': 'happy',
  'wake-up': 'relaxed',
  nap: 'relaxed',
  bedtime: 'relaxed',
  'water-glass': 'relaxed',
  study: 'neutral',
  'open-fridge': 'happy',
  coxinha: 'happy',
  pastel: 'surprised',
  'sugarcane-juice': 'relaxed',
  pamonha: 'happy',
  brigadeiro: 'happy',
  'cheese-bread': 'happy',
  chimarrao: 'relaxed',
  cafezinho: 'relaxed',
  'junina-dress': 'happy',
  quadrilha: 'happy',
  'bonfire-dance': 'happy',
  pray: 'relaxed',
  'dentist-fear': 'sad',
  football: 'happy',
  kite: 'happy',
  berimbau: 'happy',
  ...GAME_FACES,
  midnight: 'happy',
}

// Peak weight of an action's face preset; `happy` above ~0.6 closes the eyes into the anime ^^ smile.
const ACTION_FACE_WEIGHT: Record<string, number> = {
  laugh: 0.85,
  surprised: 0.85,
  cheer: 0.75,
  celebrate: 0.75,
  victory: 0.7,
  pout: 0.9,
  facepalm: 0.9,
  sigh: 0.65,
  shy: 0.55,
  bounce: 0.75,
  clap: 0.7,
  'fist-pump': 0.7,
  tada: 0.75,
  slump: 0.8,
  rage: 0.9,
  doze: 0.8,
  gasp: 0.6,
  // Held for a whole minute: a smile, with her eyes open to see the clock.
  midnight: 0.5,
}

export function actionFaceWeight(action: string): number {
  return ACTION_FACE_WEIGHT[action] ?? 0.55
}

export function expressionPreset(name: string): string {
  return EXPRESSION_PRESET[name] ?? ACTION_EXPRESSION[name] ?? 'neutral'
}

const PRESET_ENERGY: Readonly<Record<string, number>> = {
  sad: 0.55,
  relaxed: 0.6,
  happy: 1.15,
  surprised: 1.2,
  angry: 1.25,
}

/** How lively her hands are while she talks in this mood (a face preset); 1 is neutral. */
export function speechEnergy(preset: string): number {
  return PRESET_ENERGY[preset] ?? 1
}

export const VRM_EXPRESSION_ACTIONS: Record<string, readonly string[]> = {
  thinking: ['thinking'],
  laugh: ['laugh'],
  shy: ['shy'],
  embarrassed: ['shy'],
  excited: ['cheer', 'victory', 'bounce'],
  happy: ['wave'],
  love: ['heart', 'shy'],
  determined: ['nod'],
  confused: ['shrug'],
  smug: ['peace'],
  angry: ['pout', 'rage'],
  disgusted: ['facepalm', 'headshake'],
  sad: ['sigh', 'slump'],
  tired: ['yawn', 'sigh', 'doze'],
  sleep: ['yawn', 'doze'],
  sleepy: ['yawn', 'doze'],
  bored: ['sigh', 'doze'],
  surprised: ['surprised'],
  panic: ['surprised', 'gasp'],
  scared: ['surprised', 'gasp'],
  beckon: ['beckon'],
  curious: ['curious'],
  salute: ['salute'],
  whisper: ['whisper'],
  celebrate: ['celebrate'],
  relaxed: ['relaxed'],
  reading: ['reading'],
  sitting: ['sitting'],
}

export function bodyActionForExpression(expression: string): string | null {
  const actions = VRM_EXPRESSION_ACTIONS[expression]
  if (actions && actions.length > 0) return actions[Math.floor(Math.random() * actions.length)]
  // Poses named after the action itself ('wave', 'bow', 'peace'…) reach the tool as expressions.
  if (expression === 'nod' || isVrmBodyAction(expression)) return expression
  return null
}

export interface VrmLook {
  id: string
  name: string
  // Tint by MToon material name prefix; empty = model as shipped. `flat` drops the base texture since
  // tint only multiplies — light colors over a dark texture would otherwise render flat regardless.
  tints: Array<{ material: RegExp; color: string; shade?: string; flat?: boolean }>
  // Skin com arquivo próprio ao lado do mika.vrm (modelo redesenhado, sem tinta por cima).
  file?: string
  // Outfits authored inside `file`: `show` reveals their hidden `Outfit_*` meshes, `hide` drops
  // the pieces of the base clothes the outfit replaces.
  show?: RegExp
  hide?: RegExp
  /** Only for long skirts: the short one leaves the thighs as they are (`BARE_LAP`). */
  lap?: LapHeight
}

/** Seated, how far (m) what covers the thigh rises above its bone: at mid-thigh and at the knee. */
export type LapHeight = readonly [number, number]
export const BARE_LAP: LapHeight = [0.066, 0.032]

const tint = (material: RegExp, color: string, shade: string) => ({ material, color, shade })
const HAIR = /^Hair/i
const IRIS = /^EyeIris/i
const TOPS = /^Tops/i
const BOTTOMS = /^Bottoms/i
const SHOES = /^Shoes/i

// Mika Mel e Mika Suave resolvem para arquivo próprio (see vrmModelPath); a Suave é a
// candidata remodelada para comparar com a Aurora.
export const VRM_LOOKS: readonly VrmLook[] = [
  { id: 'original', name: 'Mika Aurora', tints: [] },
  { id: 'suave', name: 'Mika Suave', tints: [], file: 'mika-suave.vrm' },
  {
    id: 'mel',
    name: 'Mika Mel',
    file: 'mika-mel.vrm',
    lap: [0.123, 0.118],
    tints: [
      tint(HAIR, '#4a3a63', '#211a30'),
      tint(IRIS, '#8ccaff', '#3d86d6'),
      tint(TOPS, '#2a2a33', '#141419'),
      tint(BOTTOMS, '#2f2f3a', '#16161c'),
      tint(SHOES, '#26262e', '#111116'),
    ],
  },
]

const DARK_CLOTH = /^Haru_(Blouse|Ribbon|ShoeLeather|Stockings)/
const CREAM = /^Haru_Cream$/

export const HARU_OUTFITS: readonly VrmLook[] = [
  {
    id: 'maid',
    name: 'Maid',
    file: 'mika-mel.vrm',
    tints: [tint(DARK_CLOTH, '#2b2735', '#121019'), tint(CREAM, '#fbfaff', '#c4c3d6')],
    show: /^Outfit_Maid_/,
    hide: /^Haru_(Cardigan|Skirt|Sash|Placket)/,
    lap: [0.133, 0.131],
  },
]

const SUAVE_BOOT = /^(Shoes_|Aurora_Sole)/

export const SUAVE_OUTFITS: readonly VrmLook[] = [
  {
    id: 'haikara',
    name: 'Suave Haikara',
    file: 'mika-suave.vrm',
    tints: [tint(SUAVE_BOOT, '#4b2a2c', '#26131c')],
    show: /^Outfit_Haikara_/,
    hide: /^(Renewal_(CroppedJacket|FittedShirt|Gamepad|PixelHeart|PleatedSkirt)|Aurora_SneakerSignal)/,
    lap: [0.087, 0.075],
  },
]

/** Every outfit hidden inside a skin file, whichever skin owns it. */
export const VRM_OUTFITS: readonly VrmLook[] = [...HARU_OUTFITS, ...SUAVE_OUTFITS]

/** A skin with its own file is loaded without naming its look: the file tells which one it is. */
export function lapOf(look: VrmLook, url: string): LapHeight | undefined {
  return look.lap ?? VRM_LOOKS.find(({ file }) => file && url.endsWith(file))?.lap
}

export const ORIGINAL_LOOK = VRM_LOOKS[0] as VrmLook
export function lookById(id: string | undefined): VrmLook {
  return [...VRM_LOOKS, ...VRM_OUTFITS].find((look) => look.id === id) ?? ORIGINAL_LOOK
}

export function meshVisibleInLook(meshName: string, look: VrmLook): boolean {
  if (/^Outfit_/.test(meshName)) return look.show?.test(meshName) ?? false
  return !look.hide?.test(meshName)
}

export function parseVrmModelPath(path: string): { url: string; look: VrmLook } {
  const [url = '', fragment = ''] = currentModelPath(path.trim()).split('#')
  const id = new URLSearchParams(fragment).get('look') ?? undefined
  // Already-saved configs for the old skin also get the redesigned model.
  if (id === 'haru' && url.endsWith('vrm/mika/mika.vrm')) {
    return { url: url.replace(/mika\.vrm$/, 'mika-mel.vrm'), look: ORIGINAL_LOOK }
  }
  return { url, look: lookById(id) }
}

export function vrmModelPath(url: string, lookId: string): string {
  const file = VRM_LOOKS.find((look) => look.id === lookId)?.file
  if (file && url.endsWith('vrm/mika/mika.vrm')) return url.replace(/mika\.vrm$/, file)
  const outfit = VRM_OUTFITS.find((look) => look.id === lookId)
  if (outfit?.file) return `${url.replace(/mika\.vrm$/, outfit.file)}#look=${lookId}`
  return lookId === ORIGINAL_LOOK.id ? url : `${url}#look=${lookId}`
}

export function tintFor(materialName: string, look: VrmLook): { color: string; shade?: string; flat?: boolean } | null {
  return look.tints.find((tint) => tint.material.test(materialName)) ?? null
}
