/** Carnival and festa junina. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { cylinder, glow, group, paint, part, presence, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const clothOf = (color: string) => new THREE.MeshToonMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })

const PLUMES = 11
/** Samba fan of ostrich plumes on a short handle. */
export function buildPlumeFan(): THREE.Group {
  const outline = new THREE.Shape()
  outline.moveTo(0, 0)
  outline.bezierCurveTo(-0.012, 0.06, -0.045, 0.15, -0.02, 0.215)
  outline.bezierCurveTo(-0.008, 0.24, 0.016, 0.24, 0.024, 0.21)
  outline.bezierCurveTo(0.044, 0.15, 0.012, 0.06, 0, 0)
  const feather = new THREE.ShapeGeometry(outline, 16)
  const fan = group(
    part(cylinder(0.0065, 0.0085, 0.1, 14), toon(FX.gold), [0, 0, 0]),
    part(new THREE.SphereGeometry(0.019, 18, 14), toon(FX.gold), [0, 0.056, 0.004]),
    part(new THREE.OctahedronGeometry(0.0125), glow(FX.rose), [0, 0.056, 0.02]),
  )
  const colors = [FX.violet, FX.mint, FX.lemon, FX.orange, FX.rose, FX.pink]
  for (let i = 0; i < PLUMES; i++) {
    const side = i - (PLUMES - 1) / 2
    const plume = part(feather, clothOf(colors[Math.abs(side)]), [0, 0.05, -0.002 - (i % 2) * 0.006])
    plume.name = 'plume'
    plume.rotation.z = -side * 0.26
    fan.add(plume)
  }
  fan.scale.setScalar(0.84)
  return fan
}

/** Turns the fan about its own handle: the feathers stay open to the viewer whatever the wrist does. */
function faceViewer(root: THREE.Object3D): void {
  handle.set(0, 1, 0).applyQuaternion(root.quaternion)
  front.set(0, 0, 1).addScaledVector(handle, -handle.z)
  if (front.lengthSq() < 0.04) return
  side.crossVectors(handle, front.normalize())
  root.quaternion.setFromRotationMatrix(basis.makeBasis(side, handle, front))
}
const [handle, front, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const basis = new THREE.Matrix4()

/** The tips follow the hand a moment later, like real feathers. */
export function rufflePlumes(root: THREE.Object3D, { time }: PropClock): void {
  faceViewer(root)
  const plumes = root.children.filter(({ name }) => name === 'plume')
  plumes.forEach((plume, i) => {
    const side = i - (PLUMES - 1) / 2
    plume.rotation.set(Math.sin(time * 9 + i * 0.6) * 0.11, 0, -side * (0.26 + Math.sin(time * 9 - 0.7) * 0.022))
  })
}

const JINGLES = 5
/** Pandeiro: painted skin, wooden hoop and pairs of jingles that ring when it is struck. */
export function buildPandeiro(): THREE.Group {
  const skin = paint(256, (g, s) => {
    g.fillStyle = FX.cream
    g.fillRect(0, 0, s, s)
    for (const [radius, color] of [
      [104, FX.leaf],
      [84, FX.lemon],
      [58, FX.waterDeep],
    ] as const) {
      g.fillStyle = color
      g.beginPath()
      g.arc(s / 2, s / 2, radius, 0, Math.PI * 2)
      g.fill()
    }
  })
  const head = part(new THREE.CircleGeometry(0.108, 48), new THREE.MeshToonMaterial({ map: skin }), [0, 0.11, 0.017])
  const hoop = part(new THREE.CylinderGeometry(0.112, 0.112, 0.036, 56, 1, true), clothOf(FX.wood), [0, 0.11, 0])
  hoop.rotation.x = Math.PI / 2
  const rim = part(new THREE.TorusGeometry(0.111, 0.0036, 10, 56), toon(FX.steel), [0, 0.11, 0.0175])
  const back = part(new THREE.CircleGeometry(0.108, 48), clothOf(FX.creamShade), [0, 0.11, 0.012])
  const drum = group(back, head, hoop, rim)
  for (let i = 0; i < JINGLES; i++) {
    const turn = Math.PI * (0.1 + (i / (JINGLES - 1)) * 0.8) + (i - 2) * 0.3
    const pair = group()
    for (const lift of [-1, 1]) {
      pair.add(part(cylinder(0.0165, 0.0165, 0.0018, 24), toon(FX.gold), [0, lift * 0.0035, 0]))
    }
    pair.name = 'jingle'
    pair.position.set(Math.cos(turn) * 0.113, 0.11 + Math.sin(turn) * 0.113, 0)
    pair.rotation.z = turn - Math.PI / 2
    drum.add(pair)
  }
  return drum
}

/** Beats per second of the pandeiro: the hand (`emote-revelry.ts`), the skin and the sound share it. */
export const PANDEIRO_BEAT = 2.5
export function ringJingles(root: THREE.Object3D, { time }: PropClock): void {
  const hit = Math.abs(Math.cos(time * PANDEIRO_BEAT * Math.PI)) ** 6
  root.children.forEach((child, i) => {
    if (child.name === 'jingle')
      child.children[1].position.y = 0.0035 + hit * 0.006 * (0.6 + 0.4 * Math.sin(time * 70 + i))
  })
}

const LINE = 0.44
const TUG = 0.44
const PULL = 0.5
const TIP = [0, 0.36, 0.17] as const

/** Bamboo rod with a line; the prize is a paper fish with a ring on its nose. */
export function buildFishingRod(): THREE.Group {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, -0.07, 0),
    new THREE.Vector3(0, 0.2, 0.02),
    new THREE.Vector3(...TIP),
  )
  const rod = group(part(new THREE.TubeGeometry(curve, 30, 0.0048, 10), toon(FX.crust)))
  for (const t of [0.2, 0.42, 0.64, 0.84]) {
    rod.add(part(new THREE.SphereGeometry(0.0066, 12, 8), toon(FX.wood), curve.getPoint(t).toArray()))
  }
  const tackle = group(
    part(cylinder(0.0011, 0.0011, LINE, 5), toon(FX.white), [0, -LINE / 2, 0]),
    part(
      new THREE.TorusGeometry(0.0085, 0.0018, 8, 20, Math.PI * 1.4),
      toon(FX.steel),
      [0, -LINE - 0.007, 0],
      [0, 0, 2.4],
    ),
    part(new THREE.SphereGeometry(0.012, 16, 12), toon(FX.rose), [0, -LINE * 0.72, 0]),
    buildPaperFish(),
  )
  tackle.name = 'tackle'
  tackle.position.set(...TIP)
  rod.add(tackle)
  return rod
}

function buildPaperFish(): THREE.Group {
  const outline = new THREE.Shape()
  outline.moveTo(0, 0.06)
  outline.bezierCurveTo(0.055, 0.03, 0.045, -0.045, 0.008, -0.065)
  outline.lineTo(0.036, -0.1)
  outline.lineTo(-0.036, -0.1)
  outline.lineTo(-0.008, -0.065)
  outline.bezierCurveTo(-0.045, -0.045, -0.055, 0.03, 0, 0.06)
  const body = new THREE.ExtrudeGeometry(outline, { depth: 0.006, bevelEnabled: false, curveSegments: 18 })
  body.translate(0, 0, -0.003)
  const fish = group(part(body, toon(FX.orange)))
  for (const [y, color] of [
    [0.012, FX.lemon],
    [-0.018, FX.sky],
    [-0.045, FX.lemon],
  ] as const) {
    const scale = part(new THREE.TorusGeometry(0.021, 0.0036, 6, 24, Math.PI), clothOf(color), [0, y, 0.0045])
    scale.rotation.z = Math.PI
    fish.add(scale)
  }
  fish.add(
    part(new THREE.CircleGeometry(0.0085, 20), toon(FX.white), [0.014, 0.034, 0.0042]),
    part(new THREE.CircleGeometry(0.0046, 16), toon(FX.ink), [0.0145, 0.034, 0.005]),
  )
  fish.position.y = -LINE - 0.075
  fish.name = 'fish'
  return fish
}

/** The line hangs true whatever the rod does; the fish fights, then swings on the hook. */
export function playFishing(root: THREE.Object3D, { progress, time }: PropClock): void {
  const tackle = root.getObjectByName('tackle')
  const fish = root.getObjectByName('fish')
  if (!tackle || !fish) return
  const bite = bell((progress - TUG + 0.06) / 0.12)
  const caught = stretch(progress, PULL, PULL + 0.06)
  const swing = Math.sin(time * 4.2) * (0.05 + 0.22 * caught * (1 - stretch(progress, 0.6, 0.95)))
  tackle.quaternion
    .copy(root.quaternion)
    .invert()
    .multiply(hang.setFromEuler(hangEuler.set(0, 0, swing)))
  tackle.scale.y = 1 + 0.05 * bite * Math.sin(time * 40)
  fish.visible = caught > 0
  fish.scale.setScalar(Math.max(0.01, caught))
  fish.rotation.set(
    0,
    Math.sin(time * 3.1) * 0.7 * caught,
    Math.sin(time * 21) * 0.24 * caught * (1 - stretch(progress, 0.62, 0.85)),
  )
}
const hang = new THREE.Quaternion()
const hangEuler = new THREE.Euler()

const FLAMES = [
  [0, 0, 0.11, 0.3, FX.flame],
  [0.045, 0.03, 0.072, 0.22, FX.orange],
  [-0.05, 0.025, 0.075, 0.24, FX.orange],
  [0, 0.05, 0.062, 0.19, FX.gold],
  [0.005, 0.07, 0.036, 0.12, FX.flameCore],
] as const

function logs(): THREE.Object3D[] {
  return Array.from({ length: 8 }, (_, i) => {
    const [row, side, crossed] = [i >> 1, i % 2 ? 1 : -1, i % 4 > 1]
    const at = crossed
      ? ([side * 0.098, 0.02 + row * 0.034, 0] as const)
      : ([0, 0.02 + row * 0.034, side * 0.098] as const)
    const turn = crossed ? ([Math.PI / 2, 0, 0] as const) : ([0, 0, Math.PI / 2] as const)
    return part(cylinder(0.019, 0.019, 0.27, 14), toon(crossed ? FX.wood : FX.crust), at, turn)
  })
}

/** Square stack of logs, the São João way, on the floor beside her. */
export function buildBonfire(): THREE.Group {
  const tongues = FLAMES.map(([x, z, radius, height, color]) => {
    const drop = turnedSmooth([
      [0.0001, 0],
      [radius * 0.85, height * 0.12],
      [radius, height * 0.32],
      [radius * 0.5, height * 0.68],
      [0.0001, height],
    ])
    const tongue = part(drop, glow(color, 0.62), [x, 0.05, z])
    tongue.name = 'tongue'
    return tongue
  })
  return group(...logs(), ...tongues)
}

export function burn(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.scale.multiplyScalar(presence(progress, 0.03, 0.96))
  let i = 0
  for (const tongue of root.children) {
    if (tongue.name !== 'tongue') continue
    const beat = time * (7 + i * 1.3) + i * 2
    tongue.scale.set(1 + Math.sin(beat) * 0.08, 1 + Math.sin(beat * 1.31) * 0.2, 1 + Math.cos(beat) * 0.08)
    tongue.rotation.set(Math.sin(beat * 0.63) * 0.07, 0, Math.cos(beat * 0.77) * 0.09)
    i++
  }
}

const FLAGS = 9
/** A string of little paper flags across the top of the stage. */
export function buildBunting(): THREE.Group {
  const span = 1.05
  const sag = (t: number) => -0.1 * (1 - (2 * t - 1) ** 2)
  const points = Array.from({ length: 24 }, (_, i) => new THREE.Vector3((i / 23 - 0.5) * span, sag(i / 23), 0))
  const string = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 60, 0.0022, 6), toon(FX.white))
  const flag = new THREE.Shape([
    new THREE.Vector2(-0.036, 0),
    new THREE.Vector2(0.036, 0),
    new THREE.Vector2(0.036, -0.1),
    new THREE.Vector2(0, -0.066),
    new THREE.Vector2(-0.036, -0.1),
  ])
  const line = group(string)
  for (let i = 0; i < FLAGS; i++) {
    const t = (i + 0.5) / FLAGS
    const cloth = part(new THREE.ShapeGeometry(flag), clothOf(PARTY_COLORS[i % PARTY_COLORS.length]))
    cloth.position.set((t - 0.5) * span, sag(t), 0.002)
    cloth.name = 'flag'
    line.add(cloth)
  }
  return line
}

export function flapFlags(root: THREE.Object3D, { time }: PropClock): void {
  root.children.forEach((flag, i) => {
    if (flag.name === 'flag')
      flag.rotation.set(Math.sin(time * 3.4 + i * 0.8) * 0.28, Math.sin(time * 2.2 + i) * 0.15, 0)
  })
}
