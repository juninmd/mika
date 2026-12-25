/** What she plays with at the mini-game table, in metres. */
import * as THREE from 'three'
import { group, part, toon, turned } from './props/prop-kit'
import { buildTrucoCard } from './vrm-truco-card'

const PEN_LENGTH = 0.135
/** From where the fingers pinch the pen to its tip. */
const PEN_GRIP = 0.034

/** Origin where the fingers pinch it, tip down. */
export function buildPen(): THREE.Group {
  const top = PEN_LENGTH - PEN_GRIP
  const body = turned([
    [0.0012, -PEN_GRIP + 0.004],
    [0.0052, -PEN_GRIP + 0.018],
    [0.0052, top - 0.004],
    [0, top],
  ])
  const nib = turned([
    [0, -PEN_GRIP],
    [0.0024, -PEN_GRIP + 0.007],
  ])
  const band = new THREE.CylinderGeometry(0.0057, 0.0057, 0.004, 20)
  const pompom = new THREE.SphereGeometry(0.0105, 16, 12)
  const tip = new THREE.Object3D()
  tip.name = 'pen-tip'
  tip.position.y = -PEN_GRIP
  return group(
    part(body, toon('#ff8fbf')),
    part(nib, toon('#ff4f97')),
    part(band, toon('#ffe3a3'), [0, 0.012, 0]),
    part(pompom, toon('#fff4fa'), [0, top + 0.006, 0]),
    tip,
  )
}

/** Origin in the fist, blade up, its red side away from the palm. */
export function buildRacket(): THREE.Group {
  const face = (color: string, z: number) => {
    const rubber = part(new THREE.CylinderGeometry(0.058, 0.058, 0.003, 32), toon(color), [0, 0.122, z])
    rubber.rotation.x = Math.PI / 2
    return rubber
  }
  const wood = part(new THREE.CylinderGeometry(0.061, 0.061, 0.005, 32), toon('#e0b27c'), [0, 0.122, 0])
  wood.rotation.x = Math.PI / 2
  const handle = part(new THREE.CapsuleGeometry(0.0095, 0.09, 6, 14), toon('#c98f55'), [0, 0.012, 0])
  const neck = part(new THREE.CylinderGeometry(0.02, 0.01, 0.022, 16), toon('#e0b27c'), [0, 0.064, 0])
  neck.scale.z = 0.4
  return group(wood, face('#3a3350', 0.004), face('#e8456b', -0.004), handle, neck)
}

const DISC = { radius: 0.031, height: 0.012 }

/** Lies flat, origin in its middle. */
export function buildChecker(king: boolean): THREE.Group {
  const { radius, height } = DISC
  const half = height / 2
  const body = turned(
    [
      [0, -half],
      [radius - 0.0015, -half],
      [radius, -half + 0.0015],
      [radius, half - 0.0015],
      [radius - 0.0015, half],
      [radius * 0.74, half],
      [radius * 0.7, half - 0.002],
      [0, half - 0.002],
    ],
    36,
  )
  const piece = group(part(body, toon('#f27bb4')))
  if (king) piece.add(crown(half - 0.002))
  return piece
}

function crown(y: number): THREE.Group {
  const gold = toon('#ffd36b')
  const root = group(part(new THREE.CylinderGeometry(0.016, 0.016, 0.007, 24), gold, [0, 0.003, 0]))
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    const at = [Math.cos(angle) * 0.0135, 0.012, Math.sin(angle) * 0.0135] as const
    root.add(part(new THREE.ConeGeometry(0.005, 0.013, 10), gold, at))
  }
  root.position.y = y
  return root
}

/** Lies along the fingers, with a back on both sides: the real card is on the table. */
export function buildPlayedCard(): THREE.Group {
  const card = buildTrucoCard({ blind: true })
  card.rotation.set(-Math.PI / 2, 0, Math.PI / 2)
  return group(card)
}

/** The square she plays on: a pane of light, so it reads without a table. */
export function buildTile(): THREE.Mesh {
  const outline = new THREE.Shape()
  const half = 0.042
  outline.moveTo(-half, -half).lineTo(half, -half).lineTo(half, half).lineTo(-half, half)
  const material = new THREE.MeshBasicMaterial({
    color: '#ffb3d6',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  return part(new THREE.ShapeGeometry(outline), material, [0, 0, 0], [-Math.PI / 2, 0, 0])
}

const INK_SIDES = 8
const INK_STEPS = 72

/** The "O" she writes in the air; `drawInk` shows it up to where the pen is. */
export function buildInk(radius: number): THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial> {
  const points = Array.from({ length: INK_STEPS }, (_, i) => circlePoint(new THREE.Vector3(), i / INK_STEPS, radius))
  const curve = new THREE.CatmullRomCurve3(points, true)
  const material = new THREE.MeshBasicMaterial({ color: '#ff5fa8', transparent: true, toneMapped: false })
  const ink = new THREE.Mesh(new THREE.TubeGeometry(curve, INK_STEPS, 0.0046, INK_SIDES, true), material)
  ink.name = 'ink'
  return ink
}

/** Starts at the top and goes the way a right-handed "O" does; `turn` 1 closes it. */
export function circlePoint(out: THREE.Vector3, turn: number, radius: number): THREE.Vector3 {
  const angle = Math.PI / 2 - turn * Math.PI * 2
  return out.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
}

export function drawInk(ink: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>, turn: number): void {
  ink.geometry.setDrawRange(0, Math.round(Math.min(1, Math.max(0, turn)) * INK_STEPS) * INK_SIDES * 6)
}
