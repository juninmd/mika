/** Guns, each built around the fist that holds it (origin). The part named `flash` is the muzzle's light. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, part, starShape, toon } from '../props/prop-kit'

type Build = () => THREE.Object3D

const flashOf = (y: number, z: number, color: string, size: number): THREE.Object3D => {
  const blaze = group(
    part(new THREE.ShapeGeometry(starShape(size, size * 0.3)), glow(color, 0.95), [0, 0, 0], [0, Math.PI / 2, 0]),
    part(new THREE.SphereGeometry(size * 0.35, 12, 8), glow(FX.white, 0.9)),
    part(new THREE.ConeGeometry(size * 0.3, size * 1.8, 10), glow(color, 0.8), [0, size * 0.9, 0]),
  )
  blaze.name = 'flash'
  blaze.position.set(0, y, z)
  blaze.visible = false
  return blaze
}

export interface GunSpec {
  /** Metres from the trigger to the muzzle. */
  barrel?: number
  body?: string
  trim?: string
  mag?: 'curved' | 'box' | 'drum' | 'none'
  scope?: boolean
  stock?: boolean
  /** How chunky it is: 1 is a real rifle, 1.6 a toy or a launcher. */
  bulk?: number
  /** Energy weapons glow along the barrel. */
  energy?: string
  flash?: string
}

/** A long gun held in both hands: the trigger hand at the origin, the muzzle up +Y, its top toward +Z. */
export const gun =
  ({
    barrel = 0.58,
    body = FX.ink,
    trim = FX.steelDeep,
    mag = 'box',
    scope = false,
    stock = true,
    bulk = 1,
    energy,
    flash = FX.seed,
  }: GunSpec = {}): Build =>
  () => {
    const [metal, detail, b] = [toon(body), toon(trim), bulk]
    const root = group(
      part(box(0.035 * b, 0.26, 0.06 * b), metal, [0, 0.07, 0.055]),
      part(box(0.03, 0.045, 0.09), detail, [0, -0.012, -0.005], [0.3, 0, 0]),
      part(box(0.036 * b, 0.2, 0.045 * b), detail, [0, 0.29, 0.05]),
      part(cylinder(0.011 * b, 0.011 * b, barrel - 0.36, 12), metal, [0, 0.36 + (barrel - 0.36) / 2, 0.055]),
      part(cylinder(0.017 * b, 0.017 * b, 0.05, 12), detail, [0, barrel, 0.055]),
      part(box(0.01, 0.02, 0.03), metal, [0, barrel - 0.05, 0.08]),
      part(box(0.02 * b, 0.12, 0.012), detail, [0, 0.08, 0.055 + 0.034 * b]),
    )
    if (stock) root.add(part(box(0.03 * b, 0.17, 0.065 * b), detail, [0, -0.13, 0.04], [0.08, 0, 0]))
    if (mag === 'box') root.add(part(box(0.024, 0.055, 0.12), detail, [0, 0.12, -0.03]))
    if (mag === 'curved')
      root.add(
        part(box(0.024, 0.055, 0.08), detail, [0, 0.125, -0.01], [0.12, 0, 0]),
        part(box(0.024, 0.055, 0.08), detail, [0, 0.142, -0.075], [0.38, 0, 0]),
      )
    if (mag === 'drum') root.add(part(cylinder(0.055, 0.055, 0.045), detail, [0, 0.13, -0.03], [0, 0, Math.PI / 2]))
    if (scope)
      root.add(
        part(cylinder(0.02, 0.02, 0.17, 16), metal, [0, 0.1, 0.055 + 0.065 * b]),
        part(cylinder(0.027, 0.022, 0.04, 16), metal, [0, 0.2, 0.055 + 0.065 * b]),
        part(
          new THREE.CircleGeometry(0.022, 16),
          glow(FX.sky, 0.9),
          [0, 0.222, 0.055 + 0.065 * b],
          [-Math.PI / 2, 0, 0],
        ),
      )
    if (energy) {
      root.add(
        part(cylinder(0.019 * b, 0.019 * b, 0.16, 14), glow(energy, 0.85), [0, 0.3, 0.055]),
        part(box(0.037 * b, 0.12, 0.014), glow(energy, 0.8), [0, 0.06, 0.06]),
      )
    }
    root.add(flashOf(barrel + 0.05, 0.055, energy ?? flash, 0.12 * Math.min(1.3, b)))
    return root
  }

/** A handgun through the fist: the grip along +Y, the muzzle out along the fingers of the right hand (-X). */
export const pistol =
  (body: string = FX.ink, trim: string = FX.steelDeep, long = 0.17): Build =>
  () => {
    const root = group(
      part(box(0.045, 0.1, 0.026), toon(trim), [0.005, -0.01, 0], [0, 0, -0.12]),
      part(box(long, 0.04, 0.028), toon(body), [-long / 2 + 0.035, 0.055, 0]),
      part(box(long * 0.8, 0.012, 0.02), toon(trim), [-long * 0.4 + 0.02, 0.029, 0]),
      part(box(0.012, 0.012, 0.008), toon(trim), [-long + 0.045, 0.08, 0]),
    )
    const blaze = flashOf(0, 0, FX.seed, 0.09)
    blaze.rotation.z = Math.PI / 2
    blaze.position.set(-long + 0.01, 0.055, 0)
    root.add(blaze)
    return root
  }
