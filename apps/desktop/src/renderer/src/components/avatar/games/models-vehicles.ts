/** What she drives and what she plays with: cars, a wheel, a controller, a phone. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, part, starShape, toon } from '../props/prop-kit'

type Build = () => THREE.Object3D
const soft = (x: number, y: number, z: number, r: number): RoundedBoxGeometry => new RoundedBoxGeometry(x, y, z, 4, r)
const ball = (r: number, detail = 24): THREE.SphereGeometry =>
  new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7))

const wheelAt = (x: number, z: number, r: number, wide: number): THREE.Object3D => {
  const root = group(
    part(cylinder(r, r, wide, 24), toon(FX.ink), [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(cylinder(r * 0.55, r * 0.55, wide * 1.06, 14), toon(FX.steel), [0, 0, 0], [Math.PI / 2, 0, 0]),
  )
  root.rotation.y = Math.PI / 2
  root.position.set(x, r, z)
  return root
}

/** The front half of an open car: she stands behind it and drives. Nose toward the viewer. */
export const cabrio =
  (body: string, stripe?: string, low = false): Build =>
  () => {
    const [skin, dark, chrome] = [toon(body), toon(FX.ink), toon(FX.steel)]
    const height = low ? 0.2 : 0.26
    const root = group(
      part(soft(0.98, height, 0.62, 0.07), skin, [0, 0.12 + height / 2, 0]),
      part(soft(0.86, 0.1, 0.36, 0.05), skin, [0, 0.13 + height, -0.12]),
      part(box(0.5, 0.075, 0.02), dark, [0, 0.22, 0.31]),
      part(soft(1.02, 0.06, 0.06, 0.03), chrome, [0, 0.14, 0.31]),
      part(box(0.18, 0.05, 0.012), toon(FX.white), [0, 0.145, 0.345]),
      part(box(0.82, 0.02, 0.02), chrome, [0, 0.43 + height * 0.55, -0.24]),
      part(box(0.02, 0.2, 0.02), chrome, [0.41, 0.33 + height * 0.55, -0.24]),
      part(box(0.02, 0.2, 0.02), chrome, [-0.41, 0.33 + height * 0.55, -0.24]),
      part(box(0.8, 0.18, 0.006), toon(FX.waterLight, 0.35), [0, 0.33 + height * 0.55, -0.24]),
      wheelAt(-0.45, 0.02, 0.13, 0.12),
      wheelAt(0.45, 0.02, 0.13, 0.12),
    )
    for (const x of [-0.37, 0.37])
      root.add(
        part(cylinder(0.052, 0.052, 0.03, 20), chrome, [x, 0.25, 0.31], [Math.PI / 2, 0, 0]),
        part(new THREE.CircleGeometry(0.043, 20), glow(FX.flameCore, 0.95), [x, 0.25, 0.328]),
      )
    if (stripe)
      for (const x of [-0.09, 0.09])
        root.add(
          part(box(0.07, 0.006, 0.36), toon(stripe), [x, 0.183 + height, -0.12]),
          part(box(0.07, height * 0.5, 0.006), toon(stripe), [x, 0.15 + height * 0.68, 0.312]),
        )
    return root
  }

/** A little racing kart, open in front. */
export const kart =
  (body: string, trim: string = FX.white): Build =>
  () =>
    group(
      part(soft(0.66, 0.12, 0.62, 0.05), toon(body), [0, 0.14, 0]),
      part(soft(0.4, 0.13, 0.26, 0.06), toon(body), [0, 0.22, 0.2]),
      part(soft(0.8, 0.06, 0.07, 0.03), toon(trim), [0, 0.11, 0.36]),
      part(cylinder(0.075, 0.075, 0.01, 24), toon(trim), [0, 0.24, 0.335], [Math.PI / 2 - 0.2, 0, 0]),
      part(new THREE.ShapeGeometry(starShape(0.05, 0.022)), toon(body), [0, 0.242, 0.346], [-0.2, 0, 0]),
      wheelAt(-0.38, 0.2, 0.1, 0.13),
      wheelAt(0.38, 0.2, 0.1, 0.13),
      wheelAt(-0.38, -0.2, 0.12, 0.15),
      wheelAt(0.38, -0.2, 0.12, 0.15),
    )

/** Facing her, centred on its hub. */
export const rim: Build = () =>
  group(
    part(new THREE.TorusGeometry(0.15, 0.016, 12, 40), toon(FX.ink)),
    part(cylinder(0.045, 0.045, 0.025, 20), toon(FX.steelDeep), [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(box(0.28, 0.022, 0.012), toon(FX.steelDeep)),
    part(box(0.022, 0.15, 0.012), toon(FX.steelDeep), [0, -0.07, 0]),
  )

/** The same between her fists: `inBoth` lays its axis from hand to hand. */
export const wheel: Build = () => {
  const root = rim()
  root.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ')
  root.position.y = 0.15
  return group(root)
}

export const gamepad =
  (shell: string = FX.white, buttons: readonly string[] = [FX.tomato, FX.gold, FX.leaf, FX.waterDeep]): Build =>
  () => {
    const face = group(
      part(soft(0.17, 0.085, 0.036, 0.018), toon(shell)),
      part(new THREE.CapsuleGeometry(0.026, 0.045, 6, 12), toon(shell), [-0.075, -0.035, 0], [0, 0, -0.35]),
      part(new THREE.CapsuleGeometry(0.026, 0.045, 6, 12), toon(shell), [0.075, -0.035, 0], [0, 0, 0.35]),
      part(cylinder(0.013, 0.013, 0.02, 14), toon(FX.ink), [-0.03, -0.018, 0.022], [Math.PI / 2, 0, 0]),
      part(cylinder(0.013, 0.013, 0.02, 14), toon(FX.ink), [0.03, -0.018, 0.022], [Math.PI / 2, 0, 0]),
      part(box(0.032, 0.01, 0.01), toon(FX.ink), [-0.058, 0.012, 0.018]),
      part(box(0.01, 0.032, 0.01), toon(FX.ink), [-0.058, 0.012, 0.018]),
    )
    buttons.forEach((color, i) => {
      const turn = (i * Math.PI) / 2
      face.add(
        part(ball(0.0065, 10), toon(color), [0.058 + Math.cos(turn) * 0.014, 0.012 + Math.sin(turn) * 0.014, 0.02]),
      )
    })
    // Its face looks up and away from the viewer, at her.
    face.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ')
    face.position.y = 0.085
    return group(face)
  }

/** In front of the right fist, its screen toward her; the viewer sees the back and its light. */
export const phone =
  (shell: string = FX.ink, light: string = FX.sky): Build =>
  () =>
    group(
      part(soft(0.085, 0.17, 0.012, 0.006), toon(shell), [0, 0.045, 0.01]),
      part(box(0.076, 0.156, 0.002), glow(light, 0.85), [0, 0.045, 0.018]),
      part(cylinder(0.011, 0.011, 0.004, 14), toon(FX.steelDeep), [-0.025, 0.105, 0.002], [Math.PI / 2, 0, 0]),
    )

/** Coming at the viewer; she rides it standing in the stirrups. */
export const horse =
  (coat: string = FX.wood, mane: string = FX.soot): Build =>
  () => {
    const [skin, hair, dark] = [toon(coat), toon(mane), toon(FX.ink)]
    const root = group(
      part(soft(0.36, 0.36, 0.62, 0.14), skin, [0, 0.62, -0.05]),
      part(soft(0.2, 0.46, 0.2, 0.08), skin, [0, 0.88, 0.22], [0.5, 0, 0]),
      part(soft(0.17, 0.18, 0.36, 0.07), skin, [0, 1.06, 0.42], [0.35, 0, 0]),
      part(soft(0.15, 0.12, 0.1, 0.04), toon(FX.creamShade), [0, 0.99, 0.58], [0.35, 0, 0]),
      part(box(0.05, 0.36, 0.06), hair, [0, 1.02, 0.12], [0.5, 0, 0]),
      part(box(0.06, 0.12, 0.05), hair, [0, 1.13, 0.36], [0.5, 0, 0]),
      part(box(0.4, 0.03, 0.02), toon(FX.tomatoDeep), [0, 0.74, 0.27]),
    )
    for (const side of [-1, 1]) {
      root.add(
        part(new THREE.ConeGeometry(0.03, 0.1, 10), skin, [side * 0.06, 1.19, 0.3]),
        part(ball(0.018, 10), dark, [side * 0.085, 1.09, 0.44]),
        part(ball(0.012, 8), dark, [side * 0.035, 1.0, 0.63]),
      )
      for (const [z, name] of [
        [0.16, 'front'],
        [-0.26, 'back'],
      ] as const) {
        const leg = group(
          part(soft(0.1, 0.46, 0.11, 0.04), skin, [0, -0.2, 0]),
          part(box(0.105, 0.07, 0.12), dark, [0, -0.46, 0]),
        )
        leg.name = `${name}${side}`
        leg.position.set(side * 0.12, 0.5, z)
        root.add(leg)
      }
    }
    root.scale.setScalar(0.72)
    return group(root)
  }

/** Hollow body, neck to the left hand: for `inBoth`, strings toward the viewer. */
export const guitar =
  (body: string = FX.crust, trim: string = FX.coffee, electric = false): Build =>
  () => {
    const wood = toon(body)
    const root = group(
      part(cylinder(0.135, 0.135, 0.06, 32), wood, [0, -0.03, 0], [Math.PI / 2, 0, 0]),
      part(cylinder(0.1, 0.1, 0.06, 32), wood, [0, 0.13, 0], [Math.PI / 2, 0, 0]),
      part(cylinder(0.042, 0.042, 0.064, 24), toon(FX.ink), [0, 0.07, 0.001], [Math.PI / 2, 0, 0]),
      part(box(0.045, 0.42, 0.03), toon(trim), [0, 0.4, 0.02]),
      part(box(0.07, 0.11, 0.025), toon(trim), [0, 0.65, 0.015]),
      part(box(0.09, 0.02, 0.02), toon(trim), [0, -0.08, 0.035]),
    )
    if (electric)
      for (const side of [-1, 1])
        root.add(part(new THREE.ConeGeometry(0.055, 0.16, 12), wood, [side * 0.09, 0.21, 0], [0, 0, -side * 0.35]))
    for (let i = 0; i < 4; i++) root.add(part(box(0.002, 0.7, 0.002), toon(FX.white), [(i - 1.5) * 0.009, 0.27, 0.038]))
    return root
  }
