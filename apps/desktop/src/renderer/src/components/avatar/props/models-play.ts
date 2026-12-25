/** Toys and games. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, heartShape, paint, part, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildGamepad(): THREE.Group {
  const lying = [Math.PI / 2, 0, 0] as const
  const pad = group(part(new THREE.CapsuleGeometry(0.03, 0.07, 10, 24), toon(FX.white), [0, 0, 0], [0, 0, Math.PI / 2]))
  pad.children[0].scale.set(1, 1, 0.62)
  for (const side of [1, -1]) {
    const grip = part(new THREE.CapsuleGeometry(0.0185, 0.045, 8, 18), toon(FX.white), [side * 0.057, -0.03, 0])
    grip.rotation.z = side * 0.32
    pad.add(
      grip,
      part(cylinder(0.0115, 0.0115, 0.012, 20), toon(FX.ink), [side * 0.02, -0.013, 0.021], lying),
      part(cylinder(0.0085, 0.0085, 0.01, 20), toon(FX.steelDeep), [side * 0.02, -0.013, 0.028], lying),
      part(box(0.034, 0.01, 0.016), toon(FX.violet), [side * 0.045, 0.029, -0.006], [0, 0, side * -0.18]),
    )
  }
  pad.add(
    part(box(0.02, 0.0065, 0.006), toon(FX.ink), [-0.046, 0.008, 0.019]),
    part(box(0.0065, 0.02, 0.006), toon(FX.ink), [-0.046, 0.008, 0.019]),
    part(box(0.03, 0.005, 0.004), glow(FX.sky), [0, 0.018, 0.019]),
  )
  const buttons = [
    [0, 0.0095, FX.lemon],
    [0.0095, 0, FX.rose],
    [0, -0.0095, FX.mint],
    [-0.0095, 0, FX.sky],
  ] as const
  for (const [x, y, color] of buttons) {
    pad.add(part(cylinder(0.0045, 0.0045, 0.007, 14), toon(color), [0.046 + x, 0.008 + y, 0.02], lying))
  }
  return pad
}

const BALL = 0.095
export function buildBasketball(): THREE.Group {
  const seam = (radius: number, position: readonly [number, number, number], turn: readonly [number, number, number]) =>
    part(new THREE.TorusGeometry(radius, 0.0022, 6, 48), toon(FX.ink), position, turn)
  const bow = BALL * 0.62
  const side = Math.sqrt(BALL * BALL - bow * bow)
  return group(
    part(new THREE.SphereGeometry(BALL, 36, 26), toon(FX.orange)),
    seam(BALL, [0, 0, 0], [0, 0, 0]),
    seam(BALL, [0, 0, 0], [Math.PI / 2, 0, 0]),
    seam(side, [bow, 0, 0], [0, Math.PI / 2, 0]),
    seam(side, [-bow, 0, 0], [0, Math.PI / 2, 0]),
  )
}

/** Spins on her fingertips, slower and slower, and stops before the throw. */
export function spinBall(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.rotateY(time * 13 - Math.max(0, time - 1.5) ** 2 * 3 * (1 - stretch(progress, 0.42, 0.5)))
}

export function buildYoyo(): THREE.Group {
  const disc = group()
  for (const side of [1, -1]) {
    disc.add(
      part(cylinder(0.034, 0.028, 0.013, 32), toon(FX.rose), [0, 0, side * 0.0095], [side * -1.57, 0, 0]),
      part(cylinder(0.02, 0.02, 0.002, 28), toon(FX.lemon), [0, 0, side * 0.0165], [1.57, 0, 0]),
    )
  }
  disc.add(part(new THREE.ShapeGeometry(heartShape(0.011)), toon(FX.white), [0, 0, 0.0182]))
  disc.name = 'disc'
  const string = part(cylinder(0.0012, 0.0012, 1, 6), toon(FX.white))
  string.name = 'string'
  return group(disc, string)
}

const REACH = 0.42
/** Down, asleep at the end of the string, back up, then once around the world. */
export function playYoyo(root: THREE.Object3D, { progress, time }: PropClock): void {
  const down = stretch(progress, 0.2, 0.27) * (1 - stretch(progress, 0.4, 0.47))
  const around = stretch(progress, 0.52, 0.57) * (1 - stretch(progress, 0.74, 0.79))
  const length = 0.035 + (REACH - 0.035) * Math.max(down, around * 0.8)
  const turn = stretch(progress, 0.55, 0.75) * Math.PI * 4
  const [x, y] = [Math.sin(turn) * length, -Math.cos(turn) * length]
  const disc = root.getObjectByName('disc')
  disc?.position.set(x, y, 0)
  if (disc) disc.rotation.z = time * 26
  const string = root.getObjectByName('string')
  string?.position.set(x / 2, y / 2, 0)
  string?.scale.set(1, length, 1)
  if (string) string.rotation.z = turn
}

/** Nose toward +Z, the keel between her fingers. */
export function buildPaperPlane(): THREE.Group {
  const [nose, tail, keel] = [
    [0, 0.004, 0.12],
    [0, 0.004, -0.07],
    [0, -0.034, -0.062],
  ] as const
  const wing = (side: number) => [side * 0.066, 0.018, -0.066] as const
  const sheet = (color: string, ...corners: (readonly [number, number, number])[]) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3))
    geometry.computeVertexNormals()
    const material = toon(color)
    material.side = THREE.DoubleSide
    return part(geometry, material)
  }
  return group(
    sheet(FX.white, nose, wing(1), tail),
    sheet(FX.waterLight, nose, tail, wing(-1)),
    sheet(FX.sky, nose, tail, keel),
  )
}

const FACES = [FX.rose, FX.orange, FX.white, FX.lemon, FX.leaf, FX.waterDeep] as const
const CUBIE = 0.0245
type Turn = readonly ['x' | 'y' | 'z', number, number]
const SOLUTION: readonly Turn[] = [
  ['y', 1, 1],
  ['x', 1, -1],
  ['z', 1, 1],
  ['y', -1, -1],
  ['x', -1, 1],
  ['y', 1, 1],
  ['z', 1, -1],
  ['x', 1, 1],
  ['y', 1, -1],
]
const SOLVE_FROM = 0.16
const SOLVE_TO = 0.6

export function buildMagicCube(): THREE.Group {
  const cube = group()
  for (let i = 0; i < 27; i++) {
    const geometry = box(CUBIE * 0.93, CUBIE * 0.93, CUBIE * 0.93)
    const paints = FACES.flatMap((color) => Array.from({ length: 4 }, () => new THREE.Color(color).toArray()).flat())
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(paints, 3))
    const cubie = part(geometry, new THREE.MeshToonMaterial({ vertexColors: true }))
    cubie.userData.home = new THREE.Vector3((i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1)
    cube.add(cubie)
  }
  return cube
}

const axis = new THREE.Vector3()
const twist = new THREE.Quaternion()
const solved = (progress: number) => {
  const t = THREE.MathUtils.clamp((progress - SOLVE_FROM) / (SOLVE_TO - SOLVE_FROM), 0, 1) * SOLUTION.length
  const whole = Math.min(SOLUTION.length, Math.floor(t))
  return whole + stretch(t - whole, 0.08, 0.92)
}

/** Starts from the finished cube and undoes the turns still to come: the last one always solves it. */
export function solveCube(root: THREE.Object3D, { progress, time }: PropClock): void {
  const done = solved(progress)
  for (const cubie of root.children) {
    cubie.position.copy(cubie.userData.home as THREE.Vector3)
    cubie.quaternion.identity()
  }
  for (let i = SOLUTION.length - 1; i >= 0 && i + 1 > done; i--) {
    const [along, layer, way] = SOLUTION[i]
    const left = Math.min(1, i + 1 - done)
    axis.set(0, 0, 0)[along] = 1
    twist.setFromAxisAngle(axis, -way * left * (Math.PI / 2))
    for (const cubie of root.children) {
      if (Math.round(cubie.position[along]) !== layer) continue
      cubie.position.applyQuaternion(twist)
      cubie.quaternion.premultiply(twist)
    }
  }
  for (const cubie of root.children) cubie.position.multiplyScalar(CUBIE)
  const shown = stretch(progress, 0.58, 0.68)
  root.rotation.set(0.5, 0.7 + Math.sin(time * 1.3) * 0.25 * (1 - shown) + shown * (time - 3) * 1.6, 0)
}

/** A point on the edge of a board of these half sizes, clockwise from the top left corner. */
function aroundBoard(share: number, w: number, h: number): readonly [number, number] {
  const along = share * 4 * (w + h)
  if (along < 2 * w) return [along - w, h]
  if (along < 2 * (w + h)) return [w, h - (along - 2 * w)]
  if (along < 4 * w + 2 * h) return [w - (along - 2 * (w + h)), -h]
  return [-w, along - (4 * w + 2 * h) - h]
}

export function buildGoodGameSign(): THREE.Group {
  const face = paint(512, (g, s) => {
    g.fillStyle = FX.violetDeep
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.lemon
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    // The board is almost twice as wide as the canvas is tall.
    g.scale(0.56, 1)
    g.font = `900 ${s * 0.74}px system-ui, sans-serif`
    g.fillText('GG!', (s * 0.5) / 0.56, s * 0.54)
  })
  const sign = group(
    part(box(0.37, 0.206, 0.014), toon(FX.pink)),
    part(new THREE.PlaneGeometry(0.336, 0.172), new THREE.MeshBasicMaterial({ map: face }), [0, 0, 0.0075]),
  )
  for (let i = 0; i < 26; i++) {
    const [x, y] = aroundBoard(i / 26, 0.176, 0.0945)
    const bulb = part(new THREE.SphereGeometry(0.0058, 12, 8), toon(FX.flameCore), [x, y, 0.009])
    bulb.name = 'bulb'
    sign.add(bulb)
  }
  return sign
}

/** The lights chase each other round the board, a soft swell each: never a strobe. */
export function chaseLights(root: THREE.Object3D, { time }: PropClock): void {
  let i = 0
  for (const child of root.children) {
    if (child.name === 'bulb') child.scale.setScalar(0.85 + 0.45 * Math.max(0, Math.sin(time * 5 - i++ * 0.9)))
  }
}
