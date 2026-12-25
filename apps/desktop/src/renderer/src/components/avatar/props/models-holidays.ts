/** Christmas and New Year. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, paint, part, starShape, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

/** Hangs from her fist by the neck, gifts peeking out of it. */
export function buildGiftSack(): THREE.Group {
  const sack = part(
    turnedSmooth([
      [0.0001, -0.3],
      [0.09, -0.29],
      [0.125, -0.21],
      [0.1, -0.1],
      [0.042, -0.03],
      [0.034, -0.012],
      [0.058, 0.03],
    ]),
    new THREE.MeshToonMaterial({ color: new THREE.Color(FX.cherry), side: THREE.DoubleSide }),
  )
  const patch = part(box(0.055, 0.05, 0.004), toon(FX.leaf), [-0.03, -0.175, 0.121], [-0.22, -0.25, 0.12])
  const cord = part(new THREE.TorusGeometry(0.037, 0.0062, 10, 32), toon(FX.gold), [0, -0.016, 0], [Math.PI / 2, 0, 0])
  const peek = part(box(0.036, 0.036, 0.036), toon(FX.sky), [0.012, 0.036, 0.004], [0.3, 0.5, 0.4])
  return group(sack, patch, cord, peek)
}

/** Heavy cloth: it lags behind the hand and settles. */
export function swingSack(root: THREE.Object3D, { progress, time }: PropClock): void {
  const pull = stretch(progress, 0.14, 0.2) * (1 - stretch(progress, 0.3, 0.44))
  root.rotation.z = Math.sin(time * 3.1) * 0.05 + Math.sin(time * 19) * 0.045 * pull
}

/** A present on her palm, bow on top. */
export function buildPresent(): THREE.Group {
  const loop = (side: number) => {
    const ring = part(new THREE.TorusGeometry(0.02, 0.006, 8, 22), toon(FX.gold), [side * 0.02, 0.142, 0])
    ring.rotation.z = side * -0.55
    ring.scale.y = 0.72
    return ring
  }
  return group(
    part(box(0.12, 0.11, 0.12), toon(FX.leaf), [0, 0.055, 0]),
    part(box(0.127, 0.028, 0.127), toon(FX.leafDeep), [0, 0.112, 0]),
    part(box(0.129, 0.129, 0.026), toon(FX.gold), [0, 0.0635, 0]),
    part(box(0.026, 0.129, 0.129), toon(FX.gold), [0, 0.0635, 0]),
    loop(1),
    loop(-1),
    part(new THREE.SphereGeometry(0.0085, 14, 10), toon(FX.goldDeep), [0, 0.136, 0]),
  )
}

const TIERS = [
  [0.105, 0.062, 0.11],
  [0.085, 0.12, 0.1],
  [0.062, 0.175, 0.09],
  [0.038, 0.225, 0.075],
] as const
const BAUBLES = [FX.cherry, FX.gold, FX.sky, FX.pink] as const
export const TREE_TOP = 0.268
const STAR_ON = 0.42

/** A potted fir for one palm. The bulbs wait for the star. */
export function buildFir(): THREE.Group {
  const fir = group(
    part(cylinder(0.034, 0.025, 0.04, 28), toon(FX.cherry), [0, 0.02, 0]),
    part(cylinder(0.037, 0.037, 0.01, 28), toon(FX.gold), [0, 0.04, 0]),
    part(cylinder(0.01, 0.012, 0.04, 14), toon(FX.wood), [0, 0.055, 0]),
  )
  TIERS.forEach(([radius, y, height], tier) => {
    const cone = part(new THREE.ConeGeometry(radius, height, 9, 1), toon(tier % 2 ? FX.leaf : FX.leafDeep), [0, y, 0])
    cone.rotation.y = tier * 0.35
    const snow = part(new THREE.ConeGeometry(radius * 0.55, height * 0.5, 9, 1), toon(FX.snow), [
      0,
      y + height * 0.27,
      0,
    ])
    snow.rotation.y = tier * 0.35
    fir.add(cone, snow)
    const count = 7 - tier
    for (let i = 0; i < count; i++) {
      const turn = (i / count) * Math.PI * 2 + tier * 0.5
      const at = [Math.cos(turn) * radius * 0.86, y - height * 0.4, Math.sin(turn) * radius * 0.86] as const
      const color = BAUBLES[(i + tier) % BAUBLES.length]
      const bulb = part(new THREE.SphereGeometry(0.0125, 14, 10), glow(color, 0.9), at)
      bulb.name = 'bulb'
      fir.add(part(new THREE.SphereGeometry(0.0088, 14, 10), toon(color), at), bulb)
    }
  })
  const star = buildTreeStar()
  star.position.y = TREE_TOP
  star.name = 'star'
  fir.add(star)
  return fir
}

export function buildTreeStar(): THREE.Group {
  const solid = new THREE.ExtrudeGeometry(starShape(0.032, 0.014), {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 2,
  })
  solid.translate(0, 0, -0.004)
  return group(part(solid, toon(FX.gold)))
}

/** The star goes on, then the lights chase each other round the tree. */
export function lightFir(root: THREE.Object3D, { progress, time }: PropClock): void {
  const lit = stretch(progress, STAR_ON, STAR_ON + 0.05)
  root.rotation.y += time * 0.5 * lit
  let i = 0
  for (const child of root.children) {
    if (child.name === 'star') {
      child.visible = progress >= STAR_ON
      child.rotation.y = -root.rotation.y
    }
    if (child.name !== 'bulb') continue
    const beat = 0.5 + 0.5 * Math.sin(time * 5 + i++ * 1.9)
    child.visible = lit > 0.02
    child.scale.setScalar(Math.max(0.01, lit * (0.85 + 0.75 * beat)))
  }
}

/** Firework on a stick, pointed at the sky from her fist. */
export function buildRocket(): THREE.Group {
  const stripes = paint(64, (g, s) => {
    g.fillStyle = FX.white
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.rose
    for (let i = 0; i < 4; i++) g.fillRect(0, i * 16, s, 8)
  })
  const body = part(cylinder(0.021, 0.021, 0.11, 28), new THREE.MeshToonMaterial({ map: stripes }), [0, 0.13, 0])
  const flame = part(new THREE.ConeGeometry(0.017, 0.09, 18), glow(FX.flame, 0.95), [0, 0.03, 0], [Math.PI, 0, 0])
  flame.name = 'flame'
  flame.visible = false
  return group(
    part(cylinder(0.0032, 0.0032, 0.24, 8), toon(FX.wood), [0.0225, 0.02, 0]),
    body,
    part(new THREE.ConeGeometry(0.03, 0.05, 28), toon(FX.gold), [0, 0.209, 0]),
    part(new THREE.ShapeGeometry(starShape(0.012, 0.0055)), glow(FX.lemon), [0, 0.135, 0.0225]),
    flame,
  )
}

export const LAUNCH = 0.34
/** Off the stick and out through the top of the window. */
export function launchRocket(root: THREE.Object3D, { progress, time }: PropClock): void {
  const gone = Math.max(0, progress - LAUNCH)
  root.position.y += gone * 1.6 + gone * gone * 55
  root.position.x += Math.sin(time * 14) * 0.01 * Math.min(1, gone * 20)
  const flame = root.getObjectByName('flame')
  if (!flame) return
  flame.visible = progress > LAUNCH - 0.05
  flame.scale.set(1, 0.8 + 0.35 * Math.sin(time * 50), 1)
}

const BOARD = [0.3, 0.2] as const
/** Progress at which each face of the board comes up. */
export const COUNT_AT = [0, 0.32, 0.435, 0.55] as const

/** Year the countdown ends in: the coming one until the bells, the new one just after them. */
export const countdownYear = (now: Date): number => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0)

function boardFace(text: string, ground: string, ink: string): THREE.Mesh {
  const map = paint(256, (g, s) => {
    g.fillStyle = ground
    g.fillRect(0, 0, s, s)
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.save()
    g.translate(s / 2, s * 0.53)
    // The texture is square and the board is not.
    g.scale(BOARD[1] / BOARD[0], 1)
    g.font = `900 ${text.length > 1 ? 150 : 230}px sans-serif`
    g.fillText(text, 0, 0)
    g.restore()
  })
  return part(new THREE.PlaneGeometry(...BOARD), new THREE.MeshToonMaterial({ map }), [0, 0.03, 0.0072])
}

export function buildCountdown(): THREE.Group {
  const faces = group(
    boardFace('3', FX.sky, FX.white),
    boardFace('2', FX.violet, FX.white),
    boardFace('1', FX.rose, FX.white),
    boardFace(String(countdownYear(new Date())), FX.gold, FX.ink),
  )
  faces.name = 'faces'
  return group(part(box(BOARD[0] + 0.02, BOARD[1] + 0.02, 0.012), toon(FX.white), [0, 0.03, 0]), faces)
}

/** Each number turns up with a small jump of its own. */
export function countDown(root: THREE.Object3D, { progress }: PropClock): void {
  const shown = COUNT_AT.findLastIndex((at) => progress >= at)
  root.getObjectByName('faces')?.children.forEach((face, i) => {
    face.visible = i === shown
  })
  const since = progress - COUNT_AT[shown]
  root.rotation.y = shown > 0 ? (1 - stretch(since, 0, 0.035)) * Math.PI * 0.5 : 0
}
