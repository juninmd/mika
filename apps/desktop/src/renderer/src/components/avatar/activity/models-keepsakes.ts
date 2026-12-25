/** Paper, food and stage things. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { glow, group, paint, part, starShape, toon, turned } from '../props/prop-kit'
import type { PropClock } from '../props/prop-types'

const FLAT = [Math.PI / 2, 0, 0] as const
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z)
const cylinder = (top: number, bottom: number, height: number, sides = 24) =>
  new THREE.CylinderGeometry(top, bottom, height, sides)

function heartShape(size: number): THREE.Shape {
  const s = size
  const shape = new THREE.Shape()
  shape.moveTo(0, -s)
  shape.bezierCurveTo(-s * 1.5, 0, -s * 0.9, s * 1.1, 0, s * 0.35)
  shape.bezierCurveTo(s * 0.9, s * 1.1, s * 1.5, 0, 0, -s)
  return shape
}

/** A small picture of a sunset over the sea: a memory, not anyone's face. */
const snapshot = () =>
  paint(128, (g, size) => {
    const sky = g.createLinearGradient(0, 0, 0, size)
    sky.addColorStop(0, FX.violet)
    sky.addColorStop(0.45, FX.pink)
    sky.addColorStop(0.62, FX.seed)
    g.fillStyle = sky
    g.fillRect(0, 0, size, size)
    g.fillStyle = FX.lemon
    g.beginPath()
    g.arc(size / 2, size * 0.6, size * 0.16, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = FX.waterDeep
    g.fillRect(0, size * 0.62, size, size)
  })

const photo = () => new THREE.MeshToonMaterial({ map: snapshot() })

/** Open toward her: the covers face the viewer, a photo on one and a heart on the other. */
export function buildAlbum(): THREE.Group {
  const album = group()
  for (const side of [1, -1]) {
    const half = group(
      part(box(0.115, 0.005, 0.15), toon(FX.rose), [side * 0.059, 0, 0]),
      part(box(0.108, 0.01, 0.14), toon(FX.cream), [side * 0.056, 0.007, 0]),
    )
    if (side > 0) {
      half.add(part(new THREE.ShapeGeometry(heartShape(0.022)), toon(FX.gold), [0.045, -0.0032, 0.035], FLAT))
    } else {
      half.add(
        part(new THREE.PlaneGeometry(0.074, 0.074), toon(FX.white), [-0.05, -0.0032, 0.03], FLAT),
        part(new THREE.PlaneGeometry(0.062, 0.054), photo(), [-0.05, -0.0038, 0.026], FLAT),
      )
    }
    half.rotation.z = side * 0.2
    album.add(half)
  }
  return album
}

export function buildPolaroid(): THREE.Group {
  return group(
    part(box(0.092, 0.11, 0.002), toon(FX.white), [0, 0.06, 0]),
    part(new THREE.PlaneGeometry(0.076, 0.074), photo(), [0, 0.07, 0.0014]),
    part(new THREE.ShapeGeometry(heartShape(0.007)), toon(FX.rose), [0, 0.02, 0.0014]),
  )
}

/** Its back faces the viewer: she writes on the side she sees. */
export function buildNotepad(): THREE.Group {
  const pad = group(
    part(box(0.115, 0.15, 0.005), toon(FX.wood)),
    part(box(0.102, 0.132, 0.006), toon(FX.white), [0, -0.003, -0.004]),
    part(box(0.05, 0.016, 0.014), toon(FX.steel), [0, 0.072, -0.002]),
    part(new THREE.ShapeGeometry(starShape(0.024, 0.011)), toon(FX.gold), [0, 0, 0.0032]),
  )
  for (let line = 0; line < 5; line++) {
    pad.add(part(box(0.08, 0.002, 0.001), toon(FX.sky), [0, 0.04 - line * 0.02, -0.0074]))
  }
  return pad
}

/** Point down: held near the tip, the rubber leaning back over the hand. */
export function buildPencil(): THREE.Group {
  return group(
    part(cylinder(0.0045, 0.0045, 0.1, 6), toon(FX.gold), [0, 0.03, 0]),
    part(cylinder(0.0045, 0.001, 0.018, 12), toon(FX.creamShade), [0, -0.029, 0]),
    part(cylinder(0.0017, 0.0002, 0.006, 8), toon(FX.ink), [0, -0.036, 0]),
    part(cylinder(0.0048, 0.0048, 0.008, 12), toon(FX.steel), [0, 0.083, 0]),
    part(cylinder(0.0046, 0.0046, 0.011, 12), toon(FX.pink), [0, 0.092, 0]),
  )
}

const POPCORN = 26
export function buildPopcorn(): THREE.Group {
  const bucket = group()
  const stripes = paint(256, (g, size) => {
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? FX.rose : FX.white
      g.fillRect((i * size) / 16, 0, size / 16 + 1, size)
    }
  })
  bucket.add(part(cylinder(0.054, 0.04, 0.11, 32), new THREE.MeshToonMaterial({ map: stripes })))
  for (let i = 0; i < POPCORN; i++) {
    // Sunflower order: an even heap with no two pieces in the same place.
    const ring = Math.sqrt((i + 0.5) / POPCORN)
    const angle = i * 2.4
    const at = [Math.cos(angle) * ring * 0.046, 0.055 + (1 - ring * ring) * 0.028, Math.sin(angle) * ring * 0.046]
    const size = 0.012 + (i % 3) * 0.0015
    const piece = part(new THREE.IcosahedronGeometry(size, 1), toon(i % 4 ? FX.cream : FX.seed))
    piece.position.fromArray(at)
    bucket.add(piece)
  }
  return bucket
}

export function buildKernel(): THREE.Group {
  return group(
    part(new THREE.IcosahedronGeometry(0.0105, 1), toon(FX.cream)),
    part(new THREE.IcosahedronGeometry(0.008, 1), toon(FX.seed), [0.007, 0.004, 0.002]),
  )
}

const WISPS = 3
/** The handle is in the fist, the cup beside it. */
export function buildMug(): THREE.Group {
  const wall = turned([
    [0, -0.045],
    [0.036, -0.045],
    [0.039, -0.04],
    [0.041, 0.045],
    [0.037, 0.045],
    [0.035, 0.03],
    [0, 0.03],
  ])
  const mug = group(
    part(wall, toon(FX.pink)),
    part(new THREE.CircleGeometry(0.0355, 28), toon(FX.wood), [0, 0.032, 0], [-Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.022, 0.0055, 10, 24), toon(FX.pink), [-0.05, 0, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.014)), toon(FX.white), [0, 0, 0.0412]),
  )
  for (let i = 0; i < WISPS; i++) {
    const wisp = part(new THREE.SphereGeometry(0.008, 12, 8), toon(FX.white, 0.35))
    wisp.name = 'steam'
    mug.add(wisp)
  }
  return mug
}

export function steamMug(root: THREE.Object3D, { time }: PropClock): void {
  root.children
    .filter(({ name }) => name === 'steam')
    .forEach((wisp, i) => {
      const life = (time * 0.45 + i / WISPS) % 1
      wisp.position.set(Math.sin(life * 5 + i * 2) * 0.012, 0.045 + life * 0.09, 0)
      wisp.scale.set(1, 1.7, 1).multiplyScalar(Math.max(0.001, Math.sin(life * Math.PI)))
    })
}

export function buildDuster(): THREE.Group {
  const duster = group(
    part(cylinder(0.0065, 0.008, 0.15), toon(FX.wood), [0, 0.01, 0]),
    part(cylinder(0.011, 0.011, 0.014), toon(FX.gold), [0, 0.088, 0]),
  )
  for (let tier = 0; tier < 4; tier++) {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + tier * 0.39
      const lean = 0.95 - tier * 0.24
      const feather = part(new THREE.SphereGeometry(0.015, 10, 8), toon((i + tier) % 2 ? FX.pink : FX.label))
      feather.scale.set(1, 2.7, 0.7)
      feather.position.set(
        Math.cos(angle) * Math.sin(lean) * 0.035,
        0.115 + tier * 0.02,
        Math.sin(angle) * Math.sin(lean) * 0.035,
      )
      feather.rotation.set(Math.sin(angle) * lean, 0, -Math.cos(angle) * lean)
      duster.add(feather)
    }
  }
  return duster
}

export function buildBox(): THREE.Group {
  const parcel = group(
    part(box(0.19, 0.13, 0.14), toon(FX.crust)),
    part(box(0.03, 0.131, 0.141), toon(FX.creamShade)),
    part(new THREE.ShapeGeometry(heartShape(0.02)), toon(FX.rose), [0, 0, 0.0712]),
  )
  return parcel
}

export function buildLightstick(): THREE.Group {
  return group(
    part(cylinder(0.0115, 0.0125, 0.105), toon(FX.white)),
    part(cylinder(0.0135, 0.0135, 0.01), toon(FX.pink), [0, 0.055, 0]),
    part(new THREE.CapsuleGeometry(0.0125, 0.15, 8, 22), toon(FX.pink), [0, 0.145, 0]),
    part(new THREE.CapsuleGeometry(0.0085, 0.14, 8, 18), glow(FX.white, 0.75), [0, 0.145, 0]),
    part(new THREE.CapsuleGeometry(0.021, 0.155, 8, 22), glow(FX.pink, 0.3), [0, 0.145, 0]),
  )
}
