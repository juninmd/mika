/** Headbands, in head space (see `headpiece-hats.ts`). */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, heartShape, part, toon } from '../props/prop-kit'
import type { SwayJoint } from './head-sway'
import { type Headpiece, headpiece } from './headpiece'
import { softCone } from './soft-cone'

/** Centre and size of the arc a band follows over her hair, ear to ear. */
const ARC = { y: 0.05, halfWidth: 0.1215, height: 0.185, z: -0.012 }

class BandCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly reach: number) {
    super()
  }

  override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const angle = Math.PI / 2 + (0.5 - t) * 2 * this.reach
    return out.set(Math.cos(angle) * ARC.halfWidth, ARC.y + Math.sin(angle) * ARC.height, 0)
  }
}

/** Point of the band at `angle` from the top (radians, positive to her left). */
const onBand = (angle: number, lift = 0): THREE.Vector3 =>
  new THREE.Vector3(Math.sin(angle) * (ARC.halfWidth + lift), ARC.y + Math.cos(angle) * (ARC.height + lift), 0)

/** Reaches down behind the ears; flat like a ribbon, not a wire. */
function band(color: string, wide = 0.011, reach = 1.6): THREE.Mesh {
  const geometry = new THREE.TubeGeometry(new BandCurve(reach), 72, 0.0048, 10)
  geometry.scale(1, 1, wide / 0.0048)
  return part(geometry, toon(color))
}

const seated = (...children: THREE.Object3D[]): THREE.Group => {
  const root = group(...children)
  root.position.z = ARC.z
  root.rotation.x = -0.06
  return root
}

/** One lop, one upright: grown-up velvet ears, long and slim. */
export function buildBunnyEars(): Headpiece {
  const joints: SwayJoint[] = []
  const ears = [-1, 1].map((side) => {
    const drop = side > 0 ? 0.95 : 0.16
    const ear = (scale: number, color: string) =>
      softCone({
        profile: [
          [0, 0.012 * scale],
          [0.04, 0.021 * scale],
          [0.1, 0.0285 * scale],
          [0.15, 0.025 * scale],
          [0.19, 0.013 * scale],
          [0.205, 0.001],
        ],
        folds: [
          [0.05, side * 0.06, 0],
          [0.09, side * drop * 0.3, 0.03],
          [0.115, side * drop * 0.42, 0.04],
          [0.14, side * drop * 0.36, 0.04],
          [0.165, side * drop * 0.2, 0.02],
        ],
        flat: 0.34,
        material: toon(color),
        limp: 0.1,
        pace: 12,
      })
    const [outer, inner] = [ear(1, FX.white), ear(0.64, FX.pink)]
    inner.mesh.position.z = 0.0048
    joints.push(...outer.joints, ...inner.joints)
    const root = group(outer.mesh, inner.mesh)
    root.position.copy(onBand(side * 0.42, -0.004))
    root.rotation.z = -side * 0.22
    return root
  })
  return headpiece(group(seated(band(FX.white), ...ears)), joints)
}

/** Two hearts on springs: they bob with every nod. */
export function buildHeartBand(): Headpiece {
  const joints: SwayJoint[] = []
  const springs = [-1, 1].map((side) => {
    const pivot = new THREE.Group()
    pivot.position.copy(onBand(side * 0.46, 0))
    pivot.rotation.z = -side * 0.34
    const coil = Array.from({ length: 81 }, (_, i) => {
      const turn = (i / 80) * Math.PI * 2 * 7
      return new THREE.Vector3(Math.cos(turn) * 0.0062, (i / 80) * 0.062, Math.sin(turn) * 0.0062)
    })
    const wire = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 180, 0.0013, 6), toon(FX.steel))
    const shape = new THREE.ExtrudeGeometry(heartShape(0.027), {
      depth: 0.012,
      bevelEnabled: true,
      bevelSize: 0.0055,
      bevelThickness: 0.0055,
      bevelSegments: 5,
      curveSegments: 20,
    })
    shape.translate(0, 0, -0.006)
    pivot.add(wire, part(shape, toon(FX.rose), [0, 0.09, 0], [0, 0, side * 0.3]))
    pivot.add(part(new THREE.SphereGeometry(0.0052, 12, 10), toon(FX.white), [-0.012, 0.101, 0.012]))
    joints.push({ node: pivot, limp: 0.42, pace: 17 })
    return pivot
  })
  return headpiece(group(seated(band(FX.cherry), ...springs)), joints)
}

function plume(length: number, width: number, color: string, tip: string): THREE.Group {
  const outline = new THREE.Shape()
  outline.moveTo(0, 0)
  outline.bezierCurveTo(-width * 0.7, length * 0.25, -width * 0.75, length * 0.8, 0, length)
  outline.bezierCurveTo(width * 0.75, length * 0.8, width * 0.7, length * 0.25, 0, 0)
  const cloth = (paint: string) => new THREE.MeshToonMaterial({ color: new THREE.Color(paint), side: THREE.DoubleSide })
  const blade = part(new THREE.ShapeGeometry(outline, 18), cloth(color))
  const eye = part(new THREE.CircleGeometry(width * 0.27, 24), cloth(tip), [0, length * 0.76, 0.0012])
  eye.scale.y = 1.45
  const heart = part(new THREE.CircleGeometry(width * 0.13, 20), cloth(FX.violetDeep), [0, length * 0.78, 0.0022])
  const quill = part(box(0.0016, length * 0.9, 0.0016), toon(FX.white), [0, length * 0.45, 0.001])
  return group(blade, quill, eye, heart)
}

const PLUMES = [FX.violet, FX.mint, FX.gold, FX.rose, FX.orange, FX.rose, FX.gold, FX.mint, FX.violet] as const

/** Samba-school headdress: two rows of plumes behind a jewelled tiara. */
export function buildCarnivalPlumes(): Headpiece {
  const joints: SwayJoint[] = []
  const root = seated(band(FX.gold, 0.008, 1.25))
  PLUMES.forEach((color, i) => {
    const angle = ((i - 4) / 4) * 1.02
    const long = 0.2 - Math.abs(i - 4) * 0.013
    const feather = plume(long, 0.056, color, i % 2 ? FX.lemon : FX.sky)
    feather.position.copy(onBand(angle, -0.012))
    feather.position.z = -0.006 - (i % 2) * 0.006
    feather.rotation.set(-0.12, 0, -angle * 0.92)
    root.add(feather)
    joints.push({ node: feather, limp: 0.16, pace: 9 + (i % 3) })
  })
  for (let i = -4; i <= 4; i++) {
    const gem = part(new THREE.OctahedronGeometry(i === 0 ? 0.013 : 0.0085), glow(i % 2 ? FX.rose : FX.sky, 0.95))
    const setting = part(new THREE.OctahedronGeometry(i === 0 ? 0.0165 : 0.011), toon(FX.gold))
    const spot = onBand(i * 0.21, 0.004)
    setting.position.copy(spot).setZ(0.008)
    gem.position.copy(spot).setZ(0.0145)
    gem.scale.z = 0.7
    root.add(setting, gem)
  }
  return headpiece(group(root), joints)
}

/** Gamer headset with cat ears. */
export function buildCatHeadset(): Headpiece {
  const root = seated(band(FX.violet, 0.017, 1.42))
  root.add(part(new THREE.TubeGeometry(new BandCurve(0.95), 60, 0.0026, 8), glow(FX.mint), [0, 0.0045, 0.0145]))
  for (const side of [-1, 1]) {
    const cup = group(
      part(cylinder(0.04, 0.044, 0.026, 40), toon(FX.violet), [0, 0, 0], [0, 0, Math.PI / 2]),
      part(new THREE.TorusGeometry(0.03, 0.0042, 10, 40), glow(FX.mint), [side * 0.014, 0, 0], [0, Math.PI / 2, 0]),
      part(
        new THREE.TorusGeometry(0.036, 0.011, 12, 40),
        toon(FX.violetDeep),
        [-side * 0.015, 0, 0],
        [0, Math.PI / 2, 0],
      ),
    )
    cup.position.set(side * 0.137, 0.052, 0.004)
    const ear = part(new THREE.ConeGeometry(0.034, 0.056, 4, 1), toon(FX.violet), [0, 0.022, 0], [0, Math.PI / 4, 0])
    const light = part(
      new THREE.ConeGeometry(0.021, 0.036, 3, 1),
      glow(FX.mint, 0.9),
      [0, 0.018, 0.009],
      [0, Math.PI, 0],
    )
    const point = group(ear, light)
    ear.scale.z = light.scale.z = 0.55
    point.position.copy(onBand(side * 0.5, 0.002))
    point.rotation.z = -side * 0.42
    root.add(cup, point)
  }
  const boom = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.142, 0.03, 0.02),
    new THREE.Vector3(0.138, -0.01, 0.06),
    new THREE.Vector3(0.1, -0.028, 0.105),
  ])
  root.add(
    part(new THREE.TubeGeometry(boom, 24, 0.0028, 8), toon(FX.ink)),
    part(
      new THREE.CapsuleGeometry(0.0072, 0.012, 6, 14),
      toon(FX.steelDeep),
      [0.095, -0.029, 0.109],
      [0, 0.6, Math.PI / 2],
    ),
  )
  return headpiece(group(root), [])
}
