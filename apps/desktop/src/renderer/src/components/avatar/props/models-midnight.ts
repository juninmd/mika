/** The clock she holds for the last minute. Origin: between her hands; its front faces +Z. */
import * as THREE from 'three'
import type { FestiveDate } from '../../../lib/festive-calendar'
import { currentCelebration, secondsLeft } from '../../../lib/festive-stage'
import { FX } from '../../../lib/fx-palette'
import { FESTIVE_STICKERS } from '../../effects/bursts/sticker-festive'
import { countdownYear } from './models-holidays'
import { box, group, paint, part, starShape, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

const [WIDTH, HEIGHT] = [0.32, 0.21]
/** Raised, so her fingers hold the lower edge and never cover a number. */
const LIFT = 0.07
const WAIT = 60
const HOT = 10

/** What the board turns to when the day comes; the new year shows its own number. */
const EMBLEMS: Record<Exclude<FestiveDate, 'new-year'>, keyof typeof FESTIVE_STICKERS> = {
  christmas: 'christmas-tree',
  carnival: 'carnival',
  easter: 'easter-egg',
  'geek-pride': 'd20',
  valentines: 'love-letter',
  'festa-junina': 'bonfire',
  halloween: 'pumpkin',
}

const HEAT = [FX.rose, FX.orange, FX.violet, FX.waterDeep] as const
const ground = (left: number): string => {
  if (left === 0) return FX.gold
  return left > HOT ? FX.violetDeep : HEAT[Math.floor((left - 1) / 3)]
}

/** The square texture is stretched over a wide board: everything is drawn narrower by as much. */
function drawFace(g: CanvasRenderingContext2D, size: number, left: number): void {
  const date = currentCelebration()?.date ?? 'new-year'
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = ground(left)
  g.fillRect(0, 0, size, size)
  g.translate(size / 2, size * 0.5)
  g.scale(HEIGHT / WIDTH, 1)
  if (left === 0 && date !== 'new-year') {
    g.scale(size / 116, size / 116)
    FESTIVE_STICKERS[EMBLEMS[date]](g)
    return
  }
  const text = left === 0 ? String(countdownYear(new Date())) : String(left)
  g.fillStyle = left === 0 ? FX.ink : FX.white
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `900 ${size * (text.length > 2 ? 0.56 : 0.84)}px sans-serif`
  g.fillText(text, 0, 0)
}

export function buildMidnightBoard(): THREE.Group {
  const map = paint(256, () => {})
  const face = part(new THREE.PlaneGeometry(WIDTH, HEIGHT), new THREE.MeshToonMaterial({ map }), [0, LIFT, 0.0072])
  face.name = 'face'
  const star = (side: number) =>
    part(
      new THREE.ExtrudeGeometry(starShape(0.03, 0.014), { depth: 0.008, bevelEnabled: false }),
      toon(FX.gold),
      [side * (WIDTH / 2), LIFT + HEIGHT / 2, 0.006],
      [0, 0, side * -0.25],
    )
  const frame = part(box(WIDTH + 0.022, HEIGHT + 0.022, 0.012), toon(FX.white), [0, LIFT, 0])
  return group(frame, face, star(1), star(-1))
}

/** The PC's own clock when a date is on stage; otherwise the emote's. */
function leftOnBoard(time: number): number {
  const celebration = currentCelebration()
  return celebration ? secondsLeft(celebration.zero) : Math.max(0, Math.ceil(WAIT - time))
}

/** Repaints on each new number; the last ten and the big one also turn up with a flip. */
export function tickMidnightBoard(root: THREE.Object3D, { time }: PropClock): void {
  const left = leftOnBoard(time)
  const face = root.getObjectByName('face') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshToonMaterial> | undefined
  const { map } = face?.material ?? {}
  if (map && root.userData.left !== left) {
    const canvas = map.image as HTMLCanvasElement
    const g = canvas.getContext('2d')
    if (g) drawFace(g, canvas.width, left)
    map.needsUpdate = true
    root.userData.flippedAt = left < HOT && root.userData.left !== undefined ? time : Number.NEGATIVE_INFINITY
    root.userData.left = left
  }
  // Up there it would cover the year behind her: she throws both arms up empty, in the confetti.
  const isNewYear = left === 0 && currentCelebration()?.date === 'new-year'
  for (const child of root.children) child.visible = !isNewYear
  root.rotation.y = (1 - stretch(time - root.userData.flippedAt, 0, 0.22)) * Math.PI * 0.5
}
