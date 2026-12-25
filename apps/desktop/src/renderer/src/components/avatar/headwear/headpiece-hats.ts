/** Hats, in head space: the origin is the head bone, the crown is 0.226 m above it and her face looks to +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { cylinder, glow, group, paint, part, starShape, toon, turned } from '../props/prop-kit'
import { HAT_COVERS, type Headpiece, headpiece } from './headpiece'
import { softCone } from './soft-cone'

/** Fluff: a ball or a ring of short tufts, so white fur has an uneven edge instead of a plastic one. */
function fluff(radius: number, detail = 3): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, detail)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const tuft = 1 + 0.07 * Math.sin(x * 420 + y * 310) * Math.cos(z * 390 - y * 270)
    position.setXYZ(i, x * tuft, y * tuft, z * tuft)
  }
  geometry.computeVertexNormals()
  return geometry
}

function furBand(halfWidth: number, halfDepth: number, thick: number): THREE.BufferGeometry {
  const geometry = new THREE.TorusGeometry(1, 1, 18, 120)
  const { position } = geometry.attributes
  const { uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [around, tube] = [uv.getX(i) * Math.PI * 2, uv.getY(i) * Math.PI * 2]
    const tuft = 1 + 0.09 * Math.sin(around * 34 + Math.sin(tube * 3) * 2) * Math.cos(tube * 5)
    const out = Math.cos(tube) * thick * 0.62 * tuft
    position.setXYZ(
      i,
      Math.cos(around) * (halfWidth + out),
      Math.sin(tube) * thick * tuft,
      -Math.sin(around) * (halfDepth + out),
    )
  }
  geometry.computeVertexNormals()
  return geometry
}

export function buildSantaHat(): Headpiece {
  const cone = softCone({
    profile: [
      [0, 0.113],
      [0.035, 0.122],
      [0.07, 0.116],
      [0.105, 0.094],
      [0.15, 0.063],
      [0.2, 0.04],
      [0.255, 0.022],
      [0.3, 0.008],
    ],
    folds: [
      [0.1, 0.42, 0],
      [0.15, 0.62, 0.1],
      [0.2, 0.7, 0.12],
      [0.25, 0.45, 0.05],
    ],
    material: toon(FX.cherry),
    limp: 0.14,
    pace: 11,
  })
  cone.mesh.scale.z = 1.06
  cone.tip.add(part(fluff(0.033), toon(FX.white)))
  const hat = group(cone.mesh, part(furBand(0.119, 0.1265, 0.0235), toon(FX.white), [0, 0.004, 0]))
  hat.position.set(0, 0.145, -0.008)
  hat.rotation.set(-0.16, 0, -0.05)
  return headpiece(group(hat), cone.joints, HAT_COVERS)
}

/** Brim with a gentle wave, wider than her hair and lower at the back. */
function brim(inner: number, outer: number, wave: number, thick: number): THREE.BufferGeometry {
  const sides = 96
  const profile = [
    [inner, 0],
    [(inner + outer) / 2, 0],
    [outer - 0.004, 0],
    [outer, thick / 2],
    [outer - 0.004, thick],
    [(inner + outer) / 2, thick],
    [inner, thick],
  ] as const
  const geometry = turned(profile, sides)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    const out = (Math.hypot(x, z) - inner) / (outer - inner)
    const around = Math.atan2(z, x)
    position.setY(i, position.getY(i) + out * out * (wave * Math.cos(around * 2) - wave * 0.6))
  }
  geometry.computeVertexNormals()
  return geometry
}

export function buildWitchHat(): Headpiece {
  const cone = softCone({
    profile: [
      [0, 0.119],
      [0.045, 0.1145],
      [0.09, 0.094],
      [0.14, 0.066],
      [0.2, 0.042],
      [0.26, 0.023],
      [0.32, 0.002],
    ],
    folds: [
      [0.14, -0.2, -0.08],
      [0.2, -0.45, -0.1],
      [0.26, -0.5, 0.05],
    ],
    material: toon(FX.violetDeep),
    limp: 0.06,
    pace: 15,
  })
  const band = part(cylinder(0.121, 0.1255, 0.032, 48), toon(FX.orange), [0, 0.022, 0])
  const buckle = part(
    new THREE.TorusGeometry(0.021, 0.0045, 4, 4),
    toon(FX.gold),
    [0, 0.024, 0.1262],
    [-0.24, 0, Math.PI / 4],
  )
  const flap = part(brim(0.112, 0.212, 0.018, 0.006), toon(FX.violetDeep))
  const star = part(new THREE.ShapeGeometry(starShape(0.016, 0.007)), glow(FX.lemon), [-0.045, 0.085, 0.09])
  star.rotation.set(-0.5, -0.4, 0.2)
  const hat = group(cone.mesh, band, buckle, flap, star)
  hat.scale.z = 1.05
  hat.position.set(0, 0.148, -0.012)
  hat.rotation.set(-0.2, 0, 0.05)
  return headpiece(group(hat), cone.joints, HAT_COVERS)
}

/** Plaited straw: rows of slanted strokes, light on dark. */
function straw(): THREE.MeshToonMaterial {
  const map = paint(256, (g, size) => {
    g.fillStyle = FX.seed
    g.fillRect(0, 0, size, size)
    g.strokeStyle = FX.crust
    g.lineWidth = 2.4
    const cell = size / 16
    for (let row = 0; row < 16; row++) {
      for (let column = -1; column < 17; column++) {
        const lean = row % 2 ? cell * 0.7 : -cell * 0.7
        g.beginPath()
        g.moveTo(column * cell, row * cell)
        g.lineTo(column * cell + lean, (row + 1) * cell)
        g.stroke()
      }
    }
  })
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(5, 2)
  return new THREE.MeshToonMaterial({ map, side: THREE.DoubleSide })
}

export function buildStrawHat(): Headpiece {
  const weave = straw()
  const crown = turned(
    [
      [0.121, 0],
      [0.119, 0.035],
      [0.112, 0.066],
      [0.095, 0.088],
      [0.06, 0.1],
      [0.0001, 0.103],
    ],
    56,
  )
  const hat = group(
    part(crown, weave),
    part(brim(0.115, 0.222, 0.022, 0.005), weave),
    part(cylinder(0.1235, 0.1255, 0.028, 56), toon(FX.rose), [0, 0.019, 0]),
  )
  // Bunting colours tucked under the ribbon, like the flags of the party.
  const flag = new THREE.Shape([new THREE.Vector2(-0.014, 0), new THREE.Vector2(0.014, 0), new THREE.Vector2(0, -0.03)])
  const colors = [FX.sky, FX.lemon, FX.mint, FX.pink, FX.lemon, FX.sky]
  colors.forEach((color, i) => {
    const turn = (i - 2.5) * 0.3
    const cloth = new THREE.MeshToonMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })
    const pennant = part(new THREE.ShapeGeometry(flag), cloth, [
      Math.sin(turn) * 0.1275,
      0.036,
      Math.cos(turn) * 0.1275,
    ])
    pennant.rotation.y = turn
    hat.add(pennant)
  })
  hat.scale.z = 1.05
  hat.position.set(0, 0.148, -0.016)
  hat.rotation.set(-0.26, 0, -0.04)
  return headpiece(group(hat), [], HAT_COVERS)
}

/** New Year's cone, worn off-centre, with a tassel that never sits still. */
export function buildPartyHat(): Headpiece {
  const map = paint(256, (g, size) => {
    g.fillStyle = FX.gold
    g.fillRect(0, 0, size, size)
    g.strokeStyle = FX.white
    g.lineWidth = 17
    for (let i = -8; i < 16; i++) {
      g.beginPath()
      g.moveTo(i * 32, 0)
      g.lineTo(i * 32 + 128, size)
      g.stroke()
    }
  })
  const cone = part(
    new THREE.ConeGeometry(0.058, 0.15, 40, 1, true),
    new THREE.MeshToonMaterial({ map }),
    [0, 0.075, 0],
  )
  const tassel = new THREE.Group()
  tassel.position.y = 0.148
  const colors = [FX.white, FX.lemon, FX.pink, FX.sky, FX.white, FX.gold, FX.violet]
  colors.forEach((color, i) => {
    const strand = part(new THREE.CapsuleGeometry(0.0042, 0.036, 4, 8), toon(color), [0, 0.018, 0])
    const pivot = group(strand)
    pivot.rotation.set(Math.cos(i * 0.9) * 0.75, 0, Math.sin(i * 0.9) * 0.75)
    tassel.add(pivot)
  })
  const ring = part(new THREE.TorusGeometry(0.057, 0.0062, 8, 48), toon(FX.pink), [0, 0.003, 0], [Math.PI / 2, 0, 0])
  const hat = group(cone, ring, tassel)
  hat.position.set(0.04, 0.198, 0.01)
  hat.rotation.set(0.02, 0, -0.33)
  return headpiece(group(hat), [{ node: tassel, limp: 0.35, pace: 19 }])
}
