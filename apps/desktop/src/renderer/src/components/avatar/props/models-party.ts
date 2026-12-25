/** Things to celebrate, give and drink. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { glow, group, paint, part, stretch, toon, turned } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildBottle(): THREE.Group {
  return group(
    part(new THREE.CylinderGeometry(0.021, 0.021, 0.13, 20), toon(FX.waterLight, 0.55)),
    part(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 20), toon(FX.water, 0.85), [0, -0.018, 0]),
    part(new THREE.CylinderGeometry(0.0215, 0.0215, 0.035, 20, 1, true), toon(FX.label), [0, -0.01, 0]),
    part(new THREE.CylinderGeometry(0.009, 0.019, 0.022, 16), toon(FX.waterLight, 0.55), [0, 0.076, 0]),
    part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.014, 16), toon(FX.white), [0, 0.093, 0]),
  )
}

export function buildCannon(): THREE.Group {
  const cannon = group()
  for (let i = 0; i < 6; i++) {
    const bottom = 0.03 + i * 0.0045
    cannon.add(
      part(new THREE.CylinderGeometry(bottom + 0.0045, bottom, 0.045, 24, 1, i > 0), toon(i % 2 ? FX.white : FX.pink), [
        0,
        -0.11 + i * 0.045,
        0,
      ]),
    )
  }
  cannon.add(part(new THREE.TorusGeometry(0.058, 0.006, 8, 28), toon(FX.gold), [0, 0.138, 0], [Math.PI / 2, 0, 0]))
  cannon.add(part(new THREE.CircleGeometry(0.055, 24), toon(FX.ink), [0, 0.132, 0], [-Math.PI / 2, 0, 0]))
  return cannon
}

/** The shot kicks the tube back down before it settles. */
export function recoil(root: THREE.Object3D, { progress }: PropClock): void {
  const kick = stretch(progress, 0.4, 0.415) * (1 - stretch(progress, 0.42, 0.5))
  root.translateY(-0.05 * kick)
  root.scale.multiplyScalar(1 + 0.12 * kick)
}

export function buildBubbleWand(): THREE.Group {
  return group(
    part(new THREE.CylinderGeometry(0.003, 0.0035, 0.1, 10), toon(FX.pink), [0, 0.03, 0]),
    part(new THREE.TorusGeometry(0.02, 0.003, 8, 28), toon(FX.pink), [0, 0.099, 0]),
    part(new THREE.CircleGeometry(0.019, 24), glow(FX.sky, 0.35), [0, 0.099, 0]),
  )
}

export function buildBubbleBottle(): THREE.Group {
  return group(
    part(new THREE.CylinderGeometry(0.024, 0.026, 0.075, 20), toon(FX.mint)),
    part(new THREE.CylinderGeometry(0.0262, 0.0262, 0.026, 20, 1, true), toon(FX.white)),
    part(new THREE.CylinderGeometry(0.017, 0.017, 0.016, 18), toon(FX.pink), [0, 0.045, 0]),
  )
}

const SPARKLER_TOP = 0.2
export function buildSparkler(): THREE.Group {
  return group(
    part(new THREE.CylinderGeometry(0.0016, 0.0016, 0.24, 6), toon(FX.steelDeep), [0, 0.06, 0]),
    part(new THREE.CylinderGeometry(0.0032, 0.0032, 0.12, 8), toon(FX.storm), [0, 0.12, 0]),
    part(new THREE.SphereGeometry(0.009, 12, 10), glow(FX.flameCore), [0, SPARKLER_TOP, 0]),
  )
}

export function buildGift(): THREE.Group {
  const body = part(new THREE.BoxGeometry(0.17, 0.12, 0.17), toon(FX.pink), [0, 0.06, 0])
  const light = part(new THREE.PlaneGeometry(0.15, 0.15), glow(FX.flameCore, 0.95), [0, 0.121, 0], [-Math.PI / 2, 0, 0])
  const beam = part(new THREE.CylinderGeometry(0.15, 0.07, 0.26, 24, 1, true), glow(FX.gold, 0.22), [0, 0.25, 0])
  const ribbons = [0, Math.PI / 2].map((turn) =>
    part(new THREE.BoxGeometry(0.174, 0.122, 0.03), toon(FX.lemon), [0, 0.06, 0], [0, turn, 0]),
  )
  const lid = group(
    part(new THREE.BoxGeometry(0.186, 0.036, 0.186), toon(FX.rose)),
    part(new THREE.BoxGeometry(0.19, 0.038, 0.032), toon(FX.lemon)),
    part(new THREE.BoxGeometry(0.032, 0.038, 0.19), toon(FX.lemon)),
    part(new THREE.TorusGeometry(0.026, 0.008, 8, 20), toon(FX.lemon), [0.028, 0.034, 0], [0, 0, -0.5]),
    part(new THREE.TorusGeometry(0.026, 0.008, 8, 20), toon(FX.lemon), [-0.028, 0.034, 0], [0, 0, 0.5]),
  )
  lid.name = 'lid'
  beam.name = 'beam'
  return group(body, light, ...ribbons, lid, beam)
}

export function liftLid(root: THREE.Object3D, { progress, time }: PropClock): void {
  const open = stretch(progress, 0.42, 0.53)
  const lid = root.getObjectByName('lid')
  lid?.position.set(-0.2 * open, 0.135 + 0.26 * open, 0)
  if (lid) lid.rotation.z = 0.45 * open
  const beam = root.getObjectByName('beam')
  if (!beam) return
  beam.visible = open > 0.02
  beam.scale.set(open, open * (1 + Math.sin(time * 9) * 0.06), open)
}

const BUNCH = [
  [0, 0.42, 0],
  [-0.12, 0.36, 0.03],
  [0.12, 0.35, 0.02],
  [-0.06, 0.29, -0.09],
  [0.07, 0.28, 0.1],
] as const

export function buildBalloons(): THREE.Group {
  const bunch = group()
  BUNCH.forEach(([x, y, z], i) => {
    const color = PARTY_COLORS[i]
    const skin = part(new THREE.SphereGeometry(0.075, 24, 18), toon(color, 0.94), [x, y, z])
    skin.scale.y = 1.18
    const shine = part(new THREE.SphereGeometry(0.014, 10, 8), glow(FX.white, 0.55), [x + 0.028, y + 0.04, z + 0.056])
    const knot = part(new THREE.ConeGeometry(0.01, 0.014, 8), toon(color), [x, y - 0.092, z])
    const string = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(x * 0.15, y * 0.4, z * 0.15),
      new THREE.Vector3(x, y - 0.095, z),
    ])
    bunch.add(group(skin, shine, knot, part(new THREE.TubeGeometry(string, 10, 0.0011, 4), toon(FX.white))))
  })
  return bunch
}

/** They tug at the strings; once she lets go they rise and drift apart. */
export function floatAway(root: THREE.Object3D, { progress, time }: PropClock): void {
  const gone = Math.max(0, progress - 0.56)
  root.children.forEach((balloon, i) => {
    balloon.rotation.z = Math.sin(time * 1.7 + i * 1.3) * 0.06
    balloon.position.set((i % 2 ? -1 : 1) * i * gone * 0.35, gone * (2.6 + i * 0.5), gone * 0.3)
  })
}

export function buildGlass(): THREE.Group {
  const bowl = part(
    turned([
      [0.004, 0.03],
      [0.03, 0.06],
      [0.037, 0.095],
      [0.032, 0.135],
    ]),
    toon(FX.white, 0.3),
  )
  ;(bowl.material as THREE.Material).side = THREE.DoubleSide
  const drink = part(
    turned([
      [0.001, 0.034],
      [0.027, 0.061],
      [0.034, 0.094],
      [0.033, 0.108],
      [0, 0.108],
    ]),
    toon(FX.gold),
  )
  return group(
    bowl,
    drink,
    part(new THREE.CylinderGeometry(0.0035, 0.0035, 0.09, 10), toon(FX.waterLight, 0.7), [0, -0.012, 0]),
    part(new THREE.CylinderGeometry(0.028, 0.03, 0.004, 24), toon(FX.waterLight, 0.7), [0, -0.058, 0]),
  )
}

/** The glass tips toward her lips with the sip. */
export function tipGlass(root: THREE.Object3D, { progress }: PropClock): void {
  root.rotateX(-0.75 * stretch(progress, 0.54, 0.64) * (1 - stretch(progress, 0.74, 0.8)))
}

export function buildRose(): THREE.Group {
  const rose = group(part(new THREE.CylinderGeometry(0.0032, 0.0036, 0.2, 8), toon(FX.leafDeep), [0, 0.03, 0]))
  for (const side of [1, -1]) {
    const leaf = part(
      new THREE.SphereGeometry(0.02, 12, 8),
      toon(FX.leaf),
      [side * 0.018, 0.06 + side * 0.014, 0],
      [0, 0, side * -0.9],
    )
    leaf.scale.set(0.42, 1, 0.14)
    rose.add(leaf)
  }
  const petal = new THREE.SphereGeometry(0.024, 14, 10, 0, Math.PI, 0, Math.PI * 0.62)
  for (let i = 0; i < 13; i++) {
    const ring = i < 3 ? 0 : i < 7 ? 1 : 2
    const material = toon(ring === 0 ? FX.roseDeep : FX.rose)
    material.side = THREE.DoubleSide
    const leafed = part(petal.clone(), material, [0, 0.148 - ring * 0.004, 0], [ring * 0.24, i * 2.4, 0])
    leafed.scale.setScalar(0.62 + ring * 0.26)
    rose.add(leafed)
  }
  petal.dispose()
  return rose
}

export function buildKiss(): THREE.Group {
  const heart = paint(128, (g, s) => {
    g.fillStyle = FX.rose
    g.beginPath()
    g.moveTo(s * 0.5, s * 0.88)
    g.bezierCurveTo(-s * 0.12, s * 0.5, s * 0.16, s * 0.02, s * 0.5, s * 0.3)
    g.bezierCurveTo(s * 0.84, s * 0.02, s * 1.12, s * 0.5, s * 0.5, s * 0.88)
    g.fill()
  })
  const material = new THREE.MeshBasicMaterial({ map: heart, transparent: true, side: THREE.DoubleSide })
  return group(part(new THREE.PlaneGeometry(0.09, 0.09), material))
}
