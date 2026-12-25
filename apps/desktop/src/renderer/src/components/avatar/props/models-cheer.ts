/** Things that shake, shine and shoot. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, heartShape, part, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const UP = new THREE.Vector3(0, 1, 0)
const way = new THREE.Vector3()

/** The bow is drawn at this progress and let go at the next: the arrow leaves on the same beat. */
export const LOOSE_AT = 0.5
const LIMB = 0.24
const BRACE = 0.055
const DRAWN = 0.3
const drawLength = (progress: number) =>
  BRACE + (DRAWN - BRACE) * stretch(progress, 0.34, 0.45) * (1 - stretch(progress, LOOSE_AT, LOOSE_AT + 0.012))

/** Stands on the fist and shoots along +X. */
export function buildBow(): THREE.Group {
  const limb = (side: number) =>
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.008, 0, 0),
      new THREE.Vector3(0.022, side * 0.07, 0),
      new THREE.Vector3(-0.006, side * 0.16, 0),
      new THREE.Vector3(-0.05, side * 0.225, 0),
      new THREE.Vector3(-0.043, side * 0.262, 0),
    ])
  const bow = group(part(cylinder(0.0105, 0.0105, 0.085, 16), toon(FX.wood), [0.006, 0, 0]))
  for (const side of [1, -1]) {
    const string = part(cylinder(0.0013, 0.0013, 1, 6), toon(FX.white))
    string.name = side > 0 ? 'upper' : 'lower'
    bow.add(
      part(new THREE.TubeGeometry(limb(side), 28, 0.0078, 10), toon(FX.pink)),
      part(new THREE.SphereGeometry(0.0115, 14, 10), toon(FX.gold), [-0.043, side * 0.262, 0]),
      part(new THREE.TorusGeometry(0.0115, 0.003, 8, 20), toon(FX.gold), [0.009, side * 0.042, 0], [Math.PI / 2, 0, 0]),
      string,
    )
  }
  return bow
}

export function drawBow(root: THREE.Object3D, { progress }: PropClock): void {
  const nock = -drawLength(progress)
  for (const side of [1, -1]) {
    const string = root.getObjectByName(side > 0 ? 'upper' : 'lower')
    way.set(-0.047 - nock, side * LIMB, 0)
    string?.scale.set(1, way.length(), 1)
    string?.position.set((nock - 0.047) / 2, (side * LIMB) / 2, 0)
    string?.quaternion.setFromUnitVectors(UP, way.normalize())
  }
}

/** Its nock on the string, a heart for a point. */
export function buildHeartArrow(): THREE.Group {
  const heart = new THREE.ExtrudeGeometry(heartShape(0.026), { depth: 0.008, bevelSize: 0.003, bevelThickness: 0.003 })
  heart.translate(0, 0, -0.004)
  const arrow = group(
    part(cylinder(0.003, 0.003, 0.33, 10), toon(FX.gold), [0.165, 0, 0], [0, 0, Math.PI / 2]),
    part(heart, toon(FX.rose), [0.34, 0, 0], [0, 0, Math.PI / 2]),
  )
  for (let i = 0; i < 3; i++) {
    const vane = part(box(0.045, 0.018, 0.0016), toon(FX.white), [0.028, 0, 0])
    const turn = (i / 3) * Math.PI * 2
    vane.position.set(0.028, Math.cos(turn) * 0.01, Math.sin(turn) * 0.01)
    vane.rotation.x = turn
    arrow.add(vane)
  }
  return arrow
}

/** Rides the string until it is loosed. */
export function nockArrow(root: THREE.Object3D, { progress }: PropClock): void {
  if (progress < LOOSE_AT) root.translateX(-drawLength(progress))
}

const STRIPS = 150
const strip = new THREE.Object3D()
export function buildPomPom(): THREE.Group {
  const paper = toon(FX.white)
  paper.side = THREE.DoubleSide
  const tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(0.0085, 0.1, 4), paper, STRIPS)
  tuft.frustumCulled = false
  for (let i = 0; i < STRIPS; i++) {
    // Sunflower order over the sphere: full from every side.
    const y = 1 - (2 * (i + 0.5)) / STRIPS
    const flat = Math.sqrt(1 - y * y)
    way.set(Math.cos(i * 2.4) * flat, y, Math.sin(i * 2.4) * flat)
    strip.position.copy(way).multiplyScalar(0.043 + (i % 5) * 0.004)
    strip.quaternion.setFromUnitVectors(UP, way)
    strip.scale.set(1, 1, 0.35)
    strip.updateMatrix()
    tuft.setMatrixAt(i, strip.matrix)
    tuft.setColorAt(i, new THREE.Color([FX.pink, FX.white, FX.rose][i % 3]))
  }
  const ball = group(tuft, part(new THREE.SphereGeometry(0.05, 18, 14), toon(FX.pink)))
  ball.position.y = 0.045
  return group(ball)
}

/** Paper keeps going after the hand stops. */
export function rustle(root: THREE.Object3D, { time }: PropClock): void {
  const ball = root.children[0]
  ball.rotation.set(Math.sin(time * 15) * 0.16, time * 0.8, Math.cos(time * 13) * 0.16)
  ball.scale.setScalar(1 + Math.sin(time * 15) * 0.035)
}

export function buildMaraca(color: string): THREE.Group {
  const head = turnedSmooth([
    [0, 0.055],
    [0.02, 0.06],
    [0.039, 0.095],
    [0.034, 0.132],
    [0, 0.15],
  ])
  return group(
    part(cylinder(0.0075, 0.0095, 0.13, 14), toon(FX.wood), [0, 0.005, 0]),
    part(head, toon(color)),
    part(new THREE.TorusGeometry(0.0385, 0.0042, 8, 32), toon(FX.white), [0, 0.1, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.0355, 0.003, 8, 32), toon(FX.lemon), [0, 0.119, 0], [Math.PI / 2, 0, 0]),
  )
}

export const BLADE = 0.62
export function buildLightSword(): THREE.Group {
  const blade = group(
    part(new THREE.CapsuleGeometry(0.0085, BLADE, 8, 16), new THREE.MeshBasicMaterial({ color: FX.white })),
    part(new THREE.CapsuleGeometry(0.0145, BLADE, 8, 18), glow(FX.pink, 0.75)),
    part(new THREE.CapsuleGeometry(0.028, BLADE, 8, 20), glow(FX.rose, 0.32)),
  )
  for (const layer of blade.children) layer.position.y = BLADE / 2
  blade.position.y = 0.085
  blade.name = 'blade'
  const hilt = group(
    part(cylinder(0.0135, 0.0145, 0.15, 22), toon(FX.steel)),
    part(cylinder(0.017, 0.0145, 0.022, 22), toon(FX.ink), [0, 0.078, 0]),
    part(cylinder(0.0165, 0.0165, 0.014, 22), toon(FX.gold), [0, -0.075, 0]),
    part(box(0.007, 0.02, 0.006), toon(FX.rose), [0, 0.03, 0.0145]),
  )
  for (let i = 0; i < 4; i++)
    hilt.add(part(cylinder(0.0155, 0.0155, 0.007, 22), toon(FX.ink), [0, -0.055 + i * 0.016, 0]))
  return group(hilt, blade)
}

/** The light grows out of the hilt, hums, and goes back in. */
export function igniteBlade(root: THREE.Object3D, { progress, time }: PropClock): void {
  const lit = stretch(progress, 0.14, 0.22) * (1 - stretch(progress, 0.84, 0.9))
  const blade = root.getObjectByName('blade')
  if (!blade) return
  blade.visible = lit > 0.01
  blade.scale.set(1 + Math.sin(time * 40) * 0.05, Math.max(0.01, lit), 1 + Math.sin(time * 40) * 0.05)
}
