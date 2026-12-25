/** Halloween and the geek's day. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX, withAlpha } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { cylinder, glow, group, paint, part, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const RIBS = 9
const PUMPKIN = 0.105
/** Ribbed like the fruit, a little flat, pulled in at both ends. */
function pumpkinSkin(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(PUMPKIN, 72, 36)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const flank = Math.hypot(x, z) / PUMPKIN
    const rib = 1 - 0.075 * flank * (1 - Math.abs(Math.cos((Math.atan2(z, x) * RIBS) / 2)))
    const dent = 1 - 0.2 * (1 - flank) ** 2
    position.setXYZ(i, x * rib, y * 0.82 * dent, z * rib)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Lies on the front of the pumpkin instead of floating before it. */
function carved(shape: THREE.Shape, x: number, y: number, name: string): THREE.Mesh {
  const geometry = new THREE.ShapeGeometry(shape, 12)
  geometry.translate(x, y, 0)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [px, py] = [position.getX(i), position.getY(i)]
    position.setZ(i, Math.sqrt(Math.max(0, PUMPKIN ** 2 - px ** 2 - (py / 0.82) ** 2)) + 0.0025)
  }
  const mesh = part(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(FX.gold), toneMapped: false }))
  mesh.name = name
  return mesh
}

const outline = (points: readonly (readonly [number, number])[]) =>
  new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))

export function buildJackOLantern(): THREE.Group {
  const eye = (side: number) =>
    outline([
      [side * -0.019, -0.013],
      [side * 0.021, -0.013],
      [side * 0.017, 0.02],
    ])
  const grin = outline([
    [-0.056, 0.012],
    [-0.034, 0.001],
    [-0.024, 0.011],
    [-0.012, -0.003],
    [0.012, -0.003],
    [0.024, 0.011],
    [0.034, 0.001],
    [0.056, 0.012],
    [0.04, -0.019],
    [0.02, -0.029],
    [0.01, -0.017],
    [-0.01, -0.017],
    [-0.02, -0.029],
    [-0.04, -0.019],
  ])
  const halo = paint(128, (g, s) => {
    const light = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    light.addColorStop(0, withAlpha(FX.white, 0.55))
    light.addColorStop(1, withAlpha(FX.white, 0))
    g.fillStyle = light
    g.fillRect(0, 0, s, s)
  })
  const aura = part(new THREE.PlaneGeometry(0.5, 0.5), glow(FX.orange, 0.6, halo), [0, 0, -0.1])
  aura.name = 'aura'
  const stem = part(cylinder(0.0085, 0.016, 0.045, 7), toon(FX.leafDeep), [0.003, 0.092, 0], [0.1, 0, -0.25])
  return group(
    aura,
    part(pumpkinSkin(), toon(FX.orange)),
    stem,
    carved(eye(1), 0.04, 0.026, 'face'),
    carved(eye(-1), -0.04, 0.026, 'face'),
    carved(grin, 0, -0.022, 'face'),
  )
}

const litFace = new THREE.Color(FX.gold)
const darkFace = new THREE.Color(FX.soot)
/** The candle catches, gutters like a flame and never strobes. */
export function lightPumpkin(root: THREE.Object3D, { progress, time }: PropClock): void {
  const lit = stretch(progress, 0.24, 0.31)
  const flicker = 0.88 + 0.08 * Math.sin(time * 11) + 0.04 * Math.sin(time * 17.3)
  root.rotation.z += Math.sin(time * 15) * 0.05 * bell((progress - 0.5) / 0.22)
  for (const child of root.children) {
    if (child.name === 'aura') child.scale.setScalar(Math.max(0.01, lit * flicker))
    if (child.name !== 'face') continue
    const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial
    material.color.lerpColors(darkFace, litFace, lit * flicker)
  }
}

const HEM = 8
/** A sheet with two eyes: round on top, wavy at the hem. */
export function buildGhost(): THREE.Group {
  const geometry = turnedSmooth([
    [0.088, -0.12],
    [0.074, -0.05],
    [0.07, 0.02],
    [0.05, 0.075],
    [0.0001, 0.096],
  ])
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const low = Math.max(0, -0.02 - y) / 0.1
    const wave = Math.cos(Math.atan2(z, x) * HEM)
    position.setXYZ(i, x * (1 + wave * 0.1 * low), y + wave * 0.014 * low, z * (1 + wave * 0.1 * low))
  }
  geometry.computeVertexNormals()
  const sheet = new THREE.MeshToonMaterial({
    color: new THREE.Color(FX.snow),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.93,
  })
  const spot = (x: number, y: number, r: number, tall: number, color: string) => {
    const mesh = part(new THREE.SphereGeometry(r, 16, 12), toon(color), [x, y, Math.sqrt(0.0705 ** 2 - x * x) - 0.001])
    mesh.scale.set(1, tall, 0.4)
    return mesh
  }
  const arm = (side: number) => {
    const sleeve = part(new THREE.CapsuleGeometry(0.0155, 0.036, 8, 14), sheet, [side * 0.082, 0.005, 0.018])
    sleeve.rotation.z = side * -0.95
    sleeve.name = 'arm'
    return sleeve
  }
  return group(
    part(geometry, sheet),
    spot(-0.024, 0.032, 0.0098, 1.5, FX.ink),
    spot(0.024, 0.032, 0.0098, 1.5, FX.ink),
    spot(0, 0.002, 0.0105, 1.3, FX.roseDeep),
    spot(-0.043, 0.01, 0.009, 0.6, FX.label),
    spot(0.043, 0.01, 0.009, 0.6, FX.label),
    arm(1),
    arm(-1),
  )
}

export const GHOST_CHARGES = 0.56
/** Peeks over her shoulder, comes round in front of her and gathers itself for the leap. */
export function haunt(root: THREE.Object3D, { progress, time }: PropClock): void {
  const arms = root.children.filter(({ name }) => name === 'arm')
  arms.forEach((arm, i) => {
    arm.rotation.x = Math.sin(time * 7 + i) * 0.25
  })
  if (progress >= GHOST_CHARGES) return
  const round = stretch(progress, 0.2, 0.36)
  root.position.x += -0.34 + 0.02 * Math.sin(time * 2) + Math.sin(round * Math.PI) * -0.1
  root.position.y += 1.4 + Math.sin(time * 3.2) * 0.03 - 0.02 * round - 0.05 * stretch(progress, 0.5, 0.56)
  root.position.z += -0.16 + 0.5 * round
  root.rotation.set(0, 0.6 + 0.5 * round * (1 - stretch(progress, 0.48, 0.55) * 2), Math.sin(time * 3.2) * 0.12)
}

const D20 = 0.052
/** Violet resin with gilt edges; the numbers live on the glass (`burst-dice.ts`), here it is all glints. */
export function buildD20(): THREE.Group {
  const solid = new THREE.IcosahedronGeometry(D20, 0)
  const edges = new THREE.EdgesGeometry(solid)
  const die = group(
    part(
      solid,
      new THREE.MeshToonMaterial({
        color: new THREE.Color(FX.violet),
        flatShading: true,
      } as THREE.MeshToonMaterialParameters),
    ),
  )
  const { position } = edges.attributes
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()]
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < position.count; i += 2) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1)
    const edge = part(cylinder(0.0014, 0.0014, a.distanceTo(b), 6), toon(FX.gold))
    edge.position.lerpVectors(a, b, 0.5)
    edge.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    die.add(edge)
  }
  return die
}

/** Rattles in her cupped hands before the throw. */
export function shakeDie(root: THREE.Object3D, { progress, time }: PropClock): void {
  const shake = bell((progress - 0.1) / 0.34)
  root.position.y += Math.abs(Math.sin(time * 17)) * 0.03 * shake
  root.rotation.x += time * 6 * (progress < 0.46 ? 1 : 0)
  root.rotation.y += Math.sin(time * 13) * 0.9 * shake
}

/** From the grip on the belly to the lip of the flask. */
export const FLASK_LIP = 0.118
export function buildPotion(): THREE.Group {
  const glass = new THREE.MeshToonMaterial({
    color: new THREE.Color(FX.waterLight),
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const brew = part(new THREE.SphereGeometry(0.045, 30, 22), toon(FX.violet))
  const shine = part(new THREE.SphereGeometry(0.0475, 30, 22), glow(FX.pink, 0.22))
  shine.name = 'shine'
  const flask = turnedSmooth([
    [0.0001, -0.054],
    [0.035, -0.045],
    [0.055, 0],
    [0.036, 0.042],
    [0.0175, 0.06],
    [0.0165, 0.1],
    [0.0215, 0.108],
  ])
  const cork = part(cylinder(0.0165, 0.0135, 0.026, 18), toon(FX.crust), [0, 0.117, 0])
  cork.name = 'cork'
  const bubbles = Array.from({ length: 5 }, (_, i) => {
    const bead = part(new THREE.SphereGeometry(0.0045 + (i % 3) * 0.0016, 10, 8), glow(FX.white, 0.75))
    bead.name = 'bead'
    return bead
  })
  return group(
    brew,
    shine,
    ...bubbles,
    part(new THREE.TorusGeometry(0.0185, 0.0038, 8, 28), toon(FX.gold), [0, 0.063, 0], [Math.PI / 2, 0, 0]),
    cork,
    part(flask, glass),
  )
}

export const UNCORK = 0.27
export function brewPotion(root: THREE.Object3D, { progress, time }: PropClock): void {
  const out = stretch(progress, UNCORK, UNCORK + 0.1)
  const cork = root.getObjectByName('cork')
  cork?.position.set(0.16 * out, 0.117 + 0.3 * out - 0.35 * out * out, 0.06 * out)
  if (cork) {
    cork.rotation.z = -7 * out
    cork.visible = out < 0.98
  }
  root.getObjectByName('shine')?.scale.setScalar(1 + 0.12 * Math.sin(time * 6))
  root.children
    .filter(({ name }) => name === 'bead')
    .forEach((bead, i) => {
      const t = (time * 0.7 + i * 0.21) % 1
      bead.position.set(Math.sin(i * 2.4 + t * 4) * 0.022, -0.03 + t * 0.07, Math.cos(i * 1.9) * 0.022)
    })
}
