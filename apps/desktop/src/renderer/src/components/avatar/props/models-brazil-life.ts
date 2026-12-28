/** Things of everyday Brazil that are not food. Origin of each model: where the hand holds it, or its middle. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, type Keyframes, sampleKeys } from '../vrm-keyframes'
import { cylinder, glow, group, paint, part, presence, stretch, toon } from './prop-kit'
import type { PropClock, Vec } from './prop-types'

const UP = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
/** Cloth and straw: seen from both sides. */
export const clothOf = (color: string) =>
  new THREE.MeshToonMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })

/** Radius (m) of the football. */
export const BALL = 0.1
export function buildFootball(): THREE.Group {
  const corners = new THREE.IcosahedronGeometry(1, 0).attributes.position
  const patches: THREE.Object3D[] = []
  for (let i = 0; i < corners.count; i++) {
    at.fromBufferAttribute(corners, i).normalize()
    if (patches.some(({ position }) => position.distanceTo(at.clone().multiplyScalar(BALL * 1.002)) < 0.01)) continue
    const patch = part(new THREE.SphereGeometry(BALL * 1.02, 5, 4, 0, Math.PI * 2, 0, 0.38), toon(FX.ink))
    patch.quaternion.setFromUnitVectors(UP, at)
    // The cap is drawn around the centre of the ball: only its place in the list is told by `position`.
    const holder = group(patch)
    holder.position.copy(at).multiplyScalar(BALL * 1.002)
    patch.position.copy(at).multiplyScalar(-BALL * 1.002)
    patches.push(holder)
  }
  return group(part(new THREE.SphereGeometry(BALL, 36, 26), toon(FX.white)), ...patches)
}

/** Each touch: when, and where the middle of the ball is then (m from where she stands). */
export const TOUCHES: readonly (readonly [number, Vec])[] = [
  [0.22, [-0.1, 0.34, 0.27]],
  [0.35, [0.11, 0.34, 0.27]],
  [0.48, [-0.1, 0.34, 0.27]],
  [0.6, [0.02, 1.66, 0.12]],
  [0.73, [0, 1.13, 0.27]],
]
const GRAVITY = 9.81
/** A real throw between two touches: the arc is whatever gravity makes of the time it has. */
export function flyBall(root: THREE.Object3D, { progress, time }: PropClock): void {
  const seconds = progress > 0 ? time / progress : 1
  const next = TOUCHES.findIndex(([when]) => progress < when)
  if (next <= 0) at.set(...TOUCHES[next < 0 ? TOUCHES.length - 1 : 0][1])
  else {
    const [[from, start], [to, end]] = [TOUCHES[next - 1], TOUCHES[next]]
    const share = (progress - from) / (to - from)
    const span = (to - from) * seconds
    at.set(...start).lerp(tip.set(...end), share)
    at.y += (GRAVITY / 2) * span * span * share * (1 - share)
  }
  // It drops in from above before the first touch.
  if (next === 0) at.y += (GRAVITY / 2) * ((TOUCHES[0][0] - progress) * seconds) ** 2
  root.position.add(at)
  root.rotation.set(-time * 7 * (1 - stretch(progress, 0.68, 0.75)), 0, 0.3)
}
const tip = new THREE.Vector3()

const KITE_TAIL = 13
/** Pipa: tissue paper on bamboo sticks, a long tail of plastic strips and the line down to her hand. */
export function buildKite(): THREE.Group {
  const sail = (points: readonly (readonly [number, number])[], color: string) =>
    part(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))), clothOf(color))
  const [w, top, low] = [0.13, 0.15, 0.13]
  const paper = group(
    sail(
      [
        [0, top],
        [-w, 0.05],
        [0, 0.05],
      ],
      FX.lemon,
    ),
    sail(
      [
        [0, top],
        [0, 0.05],
        [w, 0.05],
      ],
      FX.leaf,
    ),
    sail(
      [
        [-w, 0.05],
        [-w * 0.72, -low],
        [0, -low],
        [0, 0.05],
      ],
      FX.leaf,
    ),
    sail(
      [
        [w, 0.05],
        [0, 0.05],
        [0, -low],
        [w * 0.72, -low],
      ],
      FX.lemon,
    ),
    part(new THREE.CircleGeometry(0.045, 32), toon(FX.waterDeep), [0, 0.005, 0.002]),
    part(cylinder(0.0024, 0.0024, top + low, 8), toon(FX.wood), [0, (top - low) / 2, -0.003]),
    part(cylinder(0.0024, 0.0024, w * 2, 8), toon(FX.wood), [0, 0.05, -0.003], [0, 0, Math.PI / 2]),
  )
  const tail = Array.from({ length: KITE_TAIL }, (_, i) => {
    const strip = part(new THREE.PlaneGeometry(0.036, 0.03), clothOf([FX.white, FX.lemon, FX.leaf][i % 3]))
    strip.name = 'tail'
    return strip
  })
  const kite = group(paper, ...tail)
  kite.name = 'kite'
  const line = part(cylinder(0.0011, 0.0011, 1, 5).translate(0, 0.5, 0), toon(FX.white))
  line.name = 'line'
  return group(kite, line)
}

/** Seen from her right hand: up in the sky behind her. */
const SKY = new THREE.Vector3(-0.2, 0.62, -0.3)
export const TUGS = [0.42, 0.56, 0.7] as const
export function flyKite(root: THREE.Object3D, { progress, time }: PropClock): void {
  const kite = root.getObjectByName('kite')
  const line = root.getObjectByName('line')
  if (!kite || !line) return
  const up = stretch(progress, 0.08, 0.36)
  const climb = TUGS.reduce((sum, when) => sum + stretch(progress, when, when + 0.09), 0)
  kite.position.copy(SKY).multiplyScalar(0.25 + 0.75 * up)
  kite.position.x += Math.sin(time * 1.3) * 0.07 * up
  kite.position.y += climb * 0.035 + Math.sin(time * 2.1) * 0.025
  kite.rotation.set(-0.25, 0.15, Math.sin(time * 1.3 + 0.9) * 0.22)
  line.quaternion.setFromUnitVectors(UP, at.copy(kite.position).normalize())
  line.scale.set(1, kite.position.length(), 1)
  let i = 0
  for (const strip of kite.children) {
    if (strip.name !== 'tail') continue
    const wave = Math.sin(time * 5 - i * 0.55)
    strip.position.set(wave * 0.0042 * i, -0.15 - i * 0.031, -0.004 * i)
    strip.rotation.set(0, 0.5 * wave, 0.35 * Math.cos(time * 5 - i * 0.55))
    i++
  }
}

/** A can with the line wound round it, in her other hand. */
export function buildKiteReel(): THREE.Group {
  return group(
    part(cylinder(0.029, 0.029, 0.09, 28), toon(FX.rose)),
    part(cylinder(0.0325, 0.0325, 0.042, 28), toon(FX.white)),
    part(new THREE.TorusGeometry(0.0326, 0.0016, 6, 32), toon(FX.creamShade), [0, 0.01, 0], [1.45, 0, 0]),
    part(new THREE.TorusGeometry(0.0326, 0.0016, 6, 32), toon(FX.creamShade), [0, -0.008, 0], [1.7, 0, 0]),
  )
}

const DECADE = 34
/** Terço: a loop of beads over her joined hands, with the cross at the end. */
export function buildRosary(): THREE.Group {
  const loop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, 0.012, 0),
    new THREE.Vector3(-0.034, -0.05, 0.012),
    new THREE.Vector3(0, -0.125, 0.018),
    new THREE.Vector3(0.034, -0.05, 0.012),
    new THREE.Vector3(0.022, 0.012, 0),
  ])
  const beads = Array.from({ length: DECADE }, (_, i) => {
    const large = i % 11 === 5
    return part(
      new THREE.SphereGeometry(large ? 0.0052 : 0.0036, 12, 8),
      toon(large ? FX.gold : FX.wood),
      loop.getPointAt(i / (DECADE - 1)).toArray(),
    )
  })
  const pendant = [0, 1, 2, 3].map((i) =>
    part(new THREE.SphereGeometry(i ? 0.0036 : 0.0066, 12, 8), toon(i ? FX.wood : FX.gold), [
      0,
      -0.133 - i * 0.0095,
      0.018,
    ]),
  )
  return group(
    ...beads,
    ...pendant,
    part(cylinder(0.0032, 0.0032, 0.042, 10), toon(FX.gold), [0, -0.192, 0.018]),
    part(cylinder(0.0032, 0.0032, 0.026, 10), toon(FX.gold), [0, -0.184, 0.018], [0, 0, Math.PI / 2]),
  )
}
export function swingRosary(root: THREE.Object3D, { time }: PropClock): void {
  root.rotation.set(0.02 * Math.sin(time * 1.9), 0, 0.05 * Math.sin(time * 1.5))
}

/** Light from above, wide at the floor and gone at both ends. */
export function buildLightBeam(): THREE.Group {
  const fade = paint(128, (g, size) => {
    const down = g.createLinearGradient(0, 0, 0, size)
    down.addColorStop(0, 'black')
    down.addColorStop(0.25, FX.white)
    down.addColorStop(1, 'black')
    g.fillStyle = down
    g.fillRect(0, 0, size, size)
  })
  return group(
    part(new THREE.CylinderGeometry(0.1, 0.46, 1.9, 40, 1, true), glow(FX.flameCore, 0.2, fade), [0, 0.95, 0]),
    part(new THREE.CylinderGeometry(0.05, 0.3, 1.9, 40, 1, true), glow(FX.gold, 0.13, fade), [0, 0.95, 0]),
  )
}
export function breatheLight(root: THREE.Object3D, { progress, time }: PropClock): void {
  const shine =
    presence(progress, 0.2, 0.92) > 0 ? stretch(progress, 0.2, 0.36) * (1 - stretch(progress, 0.78, 0.92)) : 0
  root.children.forEach((cone, i) => {
    const { material } = cone as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    material.opacity = shine * (0.2 - i * 0.05) * (1 + 0.12 * Math.sin(time * 1.7 + i))
  })
}

/** A dentist's hand in a mint glove; the tool goes through the fist along +X, toward her. */
function glovedHand(): THREE.Group {
  const glove = toon(FX.mint)
  const fingers = Array.from({ length: 4 }, (_, i) =>
    part(new THREE.CapsuleGeometry(0.0105, 0.026, 6, 12), glove, [0.022 - i * 0.019, -0.006, 0.027], [0, 0, 0.12]),
  )
  const palm = part(new THREE.SphereGeometry(0.036, 24, 18), glove, [-0.008, 0, 0])
  palm.scale.set(1.15, 0.85, 0.8)
  const cuff = part(cylinder(0.034, 0.029, 0.075, 24), toon(FX.white), [-0.075, -0.014, -0.006], [0, 0, 1.4])
  const thumb = part(new THREE.CapsuleGeometry(0.011, 0.03, 6, 12), glove, [0.026, 0.022, 0.014], [0, 0, 1.1])
  return group(palm, ...fingers, thumb, cuff)
}

export function buildDrill(): THREE.Group {
  const bur = part(new THREE.ConeGeometry(0.0042, 0.026, 8), toon(FX.gold), [0.104, -0.026, 0], [Math.PI, 0, 0])
  bur.name = 'bur'
  return group(
    glovedHand(),
    part(cylinder(0.0085, 0.0105, 0.13, 18), toon(FX.steel), [0.04, 0.004, 0.006], [0, 0, Math.PI / 2]),
    part(cylinder(0.0105, 0.0105, 0.024, 18), toon(FX.steelDeep), [0.104, -0.002, 0.004]),
    bur,
  )
}
export function buildDentalMirror(): THREE.Group {
  const disc = part(cylinder(0.021, 0.021, 0.004, 30), toon(FX.steelDeep), [-0.118, 0.012, 0.004], [1.15, 0, 0.3])
  const shine = part(cylinder(0.018, 0.018, 0.0046, 30), glow(FX.sky, 0.9), [-0.118, 0.0125, 0.0045], [1.15, 0, 0.3])
  const hand = glovedHand()
  hand.scale.x = -1
  return group(
    hand,
    part(cylinder(0.0036, 0.0036, 0.12, 12), toon(FX.steel), [-0.045, 0.004, 0.006], [0, 0, Math.PI / 2]),
    disc,
    shine,
  )
}

/** How near the tools are: three advances, each stopped by her "no", and then they give up. */
const NEAR: Keyframes = [
  [0.04, 0],
  [0.18, 0.5],
  [0.26, 0.42],
  [0.36, 0.78],
  [0.45, 0.62],
  [0.53, 1],
  [0.58, 0.95],
  [0.7, 0],
]
const menace =
  (side: 1 | -1) =>
  (root: THREE.Object3D, { progress, time }: PropClock) => {
    const near = sampleKeys(NEAR, progress)
    root.position.x += side * (0.5 - 0.27 * near)
    root.position.y += 0.05 - 0.05 * near + Math.sin(time * 2.6 + side) * 0.012
    root.position.z += 0.14
    root.rotation.set(0, side * 0.25, side * (-0.1 - 0.12 * near) + Math.sin(time * 38) * 0.008)
    const bur = root.getObjectByName('bur')
    if (bur) bur.rotation.y = time * 60
  }
export const menaceRight = menace(-1)
export const menaceLeft = menace(1)

/** 0 → 1 → 0 around each stroke: the wrist and the tug on the kite line both snap like this. */
export const snap = (progress: number, when: number, wide: number): number => bell((progress - when + wide / 2) / wide)
