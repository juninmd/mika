/** Easter and Valentine's. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { box, cylinder, glow, group, heartShape, paint, part, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const EGG = [
  [0.0001, -0.1],
  [0.05, -0.088],
  [0.077, -0.045],
  [0.08, 0],
] as const
const EGG_TOP = [
  [0.08, 0],
  [0.073, 0.045],
  [0.05, 0.092],
  [0.022, 0.115],
  [0.0001, 0.12],
] as const

function eggWrap(first: string, second: string): THREE.MeshToonMaterial {
  const map = paint(256, (g, s) => {
    g.fillStyle = first
    g.fillRect(0, 0, s, s)
    g.strokeStyle = second
    g.lineWidth = 16
    g.beginPath()
    for (let x = -16; x <= s + 16; x += 16) g.lineTo(x, s * 0.5 + (Math.round(x / 16) % 2 ? 22 : -22))
    g.stroke()
    g.fillStyle = FX.white
    for (let i = 0; i < 8; i++) {
      g.beginPath()
      g.arc(i * 32 + 16, s * 0.16, 9, 0, Math.PI * 2)
      g.arc(i * 32, s * 0.85, 9, 0, Math.PI * 2)
      g.fill()
    }
  })
  return new THREE.MeshToonMaterial({ map, side: THREE.DoubleSide })
}

const EGG_OPENS = 0.5
/** Chocolate egg in painted foil: it opens at the waist. */
export function buildEasterEgg(): THREE.Group {
  const inside = new THREE.MeshToonMaterial({ color: new THREE.Color(FX.wood), side: THREE.BackSide })
  const [lower, upper] = [turnedSmooth(EGG), turnedSmooth(EGG_TOP)]
  const lid = group(part(upper, eggWrap(FX.violet, FX.lemon)), part(upper.clone().scale(0.93, 0.93, 0.93), inside))
  lid.name = 'lid'
  const light = part(new THREE.CircleGeometry(0.074, 32), glow(FX.flameCore, 0.95), [0, -0.004, 0], [-1.57, 0, 0])
  light.name = 'light'
  return group(part(lower, eggWrap(FX.pink, FX.white)), light, lid)
}

export function crackEgg(root: THREE.Object3D, { progress, time }: PropClock): void {
  const open = stretch(progress, EGG_OPENS, EGG_OPENS + 0.07)
  const eager = bell((progress - 0.3) / 0.2)
  root.rotation.z = Math.sin(time * 34) * 0.07 * eager
  const lid = root.getObjectByName('lid')
  lid?.position.set(-0.14 * open, 0.05 * open, 0)
  if (lid) lid.rotation.z = 1.05 * open
  const light = root.getObjectByName('light')
  if (light) light.visible = open > 0.02
}

const PASTELS = [FX.pink, FX.sky, FX.lemon, FX.mint, FX.violet] as const
/** One small painted egg, standing on its round end. */
export function buildSmallEgg(color: string = FX.sky): THREE.Group {
  const shell = part(turnedSmooth([...EGG, ...EGG_TOP.slice(1)]), toon(color))
  const belt = part(new THREE.TorusGeometry(0.0795, 0.008, 8, 36), toon(FX.white), [0, 0.004, 0], [Math.PI / 2, 0, 0])
  const egg = group(shell, belt)
  egg.scale.setScalar(0.4)
  return group(egg)
}

const DROP_AT = 0.7
/** Wicker basket hanging from her fingers by the handle. */
export function buildEggBasket(): THREE.Group {
  const wicker = paint(128, (g, s) => {
    g.fillStyle = FX.crust
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.wood
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) if ((row + column) % 2) g.fillRect(column * 16, row * 16, 15, 15)
    }
  })
  wicker.wrapS = wicker.wrapT = THREE.RepeatWrapping
  wicker.repeat.set(4, 1)
  const weave = new THREE.MeshToonMaterial({ map: wicker, side: THREE.DoubleSide })
  const basket = group(
    part(new THREE.CylinderGeometry(0.092, 0.068, 0.075, 40, 1, true), weave, [0, -0.13, 0]),
    part(new THREE.CircleGeometry(0.084, 36), toon(FX.leaf), [0, -0.115, 0], [-Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.093, 0.0065, 10, 48), toon(FX.wood), [0, -0.092, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.0925, 0.0055, 10, 40, Math.PI), toon(FX.wood), [0, -0.093, 0]),
    part(new THREE.TorusGeometry(0.018, 0.006, 8, 20), toon(FX.pink), [0.018, -0.088, 0.095], [0, 0, -0.5]),
    part(new THREE.TorusGeometry(0.018, 0.006, 8, 20), toon(FX.pink), [-0.018, -0.088, 0.095], [0, 0, 0.5]),
  )
  basket.children[3].scale.y = 1.02
  PASTELS.forEach((color, i) => {
    const egg = buildSmallEgg(color)
    const turn = i * 1.35
    egg.position.set(Math.cos(turn) * 0.043, -0.092, Math.sin(turn) * 0.043)
    egg.rotation.set(Math.sin(turn) * 0.4, 0, -Math.cos(turn) * 0.4)
    if (i === 0) egg.name = 'found'
    basket.add(egg)
  })
  return basket
}

export function fillBasket(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.rotation.z = Math.sin(time * 2.7) * 0.07 + bell((progress - DROP_AT) / 0.12) * 0.12
  const found = root.getObjectByName('found')
  if (found) found.visible = progress >= DROP_AT
}

const LETTER = [0.17, 0.115] as const
const LETTER_OPENS = 0.5
/** Envelope with a heart for a seal; the flap opens upwards. */
export function buildLoveLetter(): THREE.Group {
  const [w, h] = LETTER
  const sided = (color: string) => new THREE.MeshToonMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })
  const pocket = new THREE.Shape([
    new THREE.Vector2(-w / 2, h / 2),
    new THREE.Vector2(0, -h * 0.06),
    new THREE.Vector2(w / 2, h / 2),
    new THREE.Vector2(w / 2, -h / 2),
    new THREE.Vector2(-w / 2, -h / 2),
  ])
  const triangle = new THREE.Shape([
    new THREE.Vector2(-w / 2, 0),
    new THREE.Vector2(w / 2, 0),
    new THREE.Vector2(0, -h * 0.62),
  ])
  const flap = group(
    part(new THREE.ShapeGeometry(triangle), sided(FX.label)),
    part(new THREE.ShapeGeometry(heartShape(0.017)), toon(FX.rose), [0, -h * 0.58, 0.0015]),
  )
  flap.position.set(0, h / 2, 0.005)
  flap.name = 'flap'
  const note = part(box(w * 0.88, h * 0.9, 0.0015), toon(FX.white), [0, 0, 0.001])
  note.name = 'note'
  return group(
    part(box(w, h, 0.002), toon(FX.label), [0, 0, -0.0015]),
    note,
    part(new THREE.ShapeGeometry(pocket), sided(FX.pink), [0, 0, 0.0035]),
    flap,
  )
}

export function openLetter(root: THREE.Object3D, { progress, time }: PropClock): void {
  const open = stretch(progress, LETTER_OPENS, LETTER_OPENS + 0.07)
  root.rotation.z += Math.sin(time * 2.6) * 0.05
  const flap = root.getObjectByName('flap')
  if (flap) flap.rotation.x = -open * Math.PI * 0.94
  const note = root.getObjectByName('note')
  if (note) note.position.y = 0.055 * stretch(progress, LETTER_OPENS + 0.05, LETTER_OPENS + 0.14)
}

const SWEETS = [
  [-0.036, 0.024],
  [0, 0.03],
  [0.036, 0.024],
  [-0.021, -0.006],
  [0.021, -0.006],
  [0, -0.036],
] as const
const TAKEN = 0.36

function sweet(i: number): THREE.Group {
  const dome = part(new THREE.SphereGeometry(0.0135, 20, 14), toon(i % 2 ? FX.wood : FX.soot))
  dome.scale.y = 0.8
  const drizzle = part(
    new THREE.TorusGeometry(0.0062, 0.0021, 8, 20),
    toon(i % 3 ? FX.label : FX.cream),
    [0, 0.0098, 0],
  )
  drizzle.rotation.x = Math.PI / 2
  return group(part(cylinder(0.0148, 0.0115, 0.008, 20), toon(FX.gold), [0, -0.007, 0]), dome, drizzle)
}

export const buildSweet = (): THREE.Group => sweet(1)

/** Heart-shaped box on her palm, tilted so the viewer sees the chocolates. */
export function buildChocolateBox(): THREE.Group {
  const slab = (size: number, depth: number, color: string, y: number) => {
    const solid = new THREE.ExtrudeGeometry(heartShape(size), { depth, bevelEnabled: false, curveSegments: 24 })
    return part(solid, toon(color), [0, y, 0], [-Math.PI / 2, 0, 0])
  }
  const tray = group(slab(0.082, 0.02, FX.cherry, 0), slab(0.075, 0.004, FX.cream, 0.018))
  SWEETS.forEach(([x, z], i) => {
    const one = sweet(i)
    one.position.set(x, 0.034, -z)
    if (i === 1) one.name = 'taken'
    tray.add(one)
  })
  const lid = group(
    slab(0.086, 0.016, FX.rose, 0),
    part(box(0.175, 0.0175, 0.018), toon(FX.white), [0, 0.0085, -0.012]),
  )
  lid.name = 'lid'
  return group(tray, lid)
}

export function offerChocolates(root: THREE.Object3D, { progress }: PropClock): void {
  const open = stretch(progress, 0.14, 0.26)
  const lid = root.getObjectByName('lid')
  lid?.position.set(0.02 * open, 0.026 + 0.062 * open, -0.07 * open)
  if (lid) lid.rotation.x = 1.25 * open
  const taken = root.getObjectByName('taken')
  if (taken) taken.visible = progress < TAKEN
}
