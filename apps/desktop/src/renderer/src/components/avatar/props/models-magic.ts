/** Tricks, weather and stage gear. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX, withAlpha } from '../../../lib/fx-palette'
import { juggleTurns } from '../emotes/juggle-clock'
import { glow, group, paint, part, starShape, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

export const WAND_TIP = 0.235
export function buildWand(): THREE.Group {
  const star = new THREE.ExtrudeGeometry(starShape(0.036, 0.016), {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 2,
  })
  star.translate(0, 0, -0.004)
  return group(
    part(new THREE.CylinderGeometry(0.0045, 0.006, 0.25, 12), toon(FX.white), [0, 0.075, 0]),
    part(new THREE.TorusGeometry(0.007, 0.0025, 8, 16), toon(FX.pink), [0, 0.03, 0], [Math.PI / 2, 0, 0]),
    part(star, toon(FX.gold), [0, WAND_TIP, 0]),
  )
}

const BOLT_STEPS = 9
/** Height of the storm above the raised hand. */
const BOLT_HEIGHT = 0.42

/** A flat zigzag from the cloud down to her hand, thick at the top. */
function boltGeometry(width: number, seed: number): THREE.BufferGeometry {
  const points: number[] = []
  const index: number[] = []
  for (let i = 0; i <= BOLT_STEPS; i++) {
    const t = i / BOLT_STEPS
    const bend = i === 0 || i === BOLT_STEPS ? 0 : Math.sin(i * 12.9 + seed * 78.2) * 0.065
    const half = width * (0.35 + t * 0.65)
    points.push(bend - half, t * BOLT_HEIGHT, 0, bend + half, t * BOLT_HEIGHT, 0)
    if (i < BOLT_STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setIndex(index)
  return geometry
}

export function buildStorm(): THREE.Group {
  const storm = group()
  for (let seed = 0; seed < 3; seed++) {
    storm.add(
      group(
        part(boltGeometry(0.02, seed), glow(FX.violet, 0.55), [0, 0, -0.002]),
        part(boltGeometry(0.007, seed), new THREE.MeshBasicMaterial({ color: FX.bolt, side: THREE.DoubleSide })),
      ),
    )
  }
  const puffs = [
    [0, 0.47, 0, 0.1],
    [-0.12, 0.45, 0.02, 0.075],
    [0.13, 0.45, 0, 0.08],
    [-0.21, 0.44, -0.01, 0.05],
    [0.22, 0.44, 0.01, 0.052],
    [0.05, 0.5, -0.05, 0.08],
  ] as const
  const cloud = group(
    ...puffs.map(([x, y, z, r]) => part(new THREE.SphereGeometry(r, 18, 14), toon(FX.storm), [x, y, z])),
  )
  cloud.scale.y = 1
  storm.add(cloud)
  return storm
}

/** The cloud gathers first; the bolts then take turns, never two frames alike. */
export function strike(root: THREE.Object3D, { progress, time }: PropClock): void {
  const live = progress > 0.38 && progress < 0.5
  const turn = Math.floor(time * 16) % 3
  root.children.forEach((child, i) => {
    if (i < 3) child.visible = live && i === turn
    else child.position.x = Math.sin(time * 1.4) * 0.012
  })
}

export function buildCrystalBall(): THREE.Group {
  const mist = paint(256, (g, s) => {
    g.fillStyle = FX.violetDeep
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [((i * 97) % 100) / 100, ((i * 57) % 100) / 100, 0.1 + ((i * 31) % 10) / 60]
      const cloud = g.createRadialGradient(x * s, y * s, 0, x * s, y * s, r * s)
      cloud.addColorStop(0, withAlpha(i % 2 ? FX.pink : FX.sky, 0.65))
      cloud.addColorStop(1, withAlpha(FX.violet, 0))
      g.fillStyle = cloud
      g.fillRect(0, 0, s, s)
    }
  })
  const inner = part(new THREE.SphereGeometry(0.072, 32, 24), new THREE.MeshBasicMaterial({ map: mist }))
  inner.name = 'mist'
  return group(
    inner,
    part(new THREE.SphereGeometry(0.079, 32, 24), toon(FX.waterLight, 0.28)),
    part(new THREE.SphereGeometry(0.013, 12, 8), glow(FX.white, 0.8), [0.03, 0.045, 0.056]),
    part(new THREE.SphereGeometry(0.1, 24, 18), glow(FX.violet, 0.16)),
  )
}

export function scryBall(root: THREE.Object3D, { time }: PropClock): void {
  root.position.y += Math.sin(time * 2.2) * 0.012
  const mist = root.getObjectByName('mist')
  mist?.rotation.set(time * 0.3, time * 0.9, 0)
}

const JUGGLE_COLORS = [FX.pink, FX.lemon, FX.sky] as const
/** Half the distance between her hands, and the top of the arc (m above them). */
const JUGGLE_HALF = 0.17
const JUGGLE_TOP = 0.42
/** Share of a throw spent in the air. */
const AIRBORNE = 0.76

export function buildJuggleBalls(): THREE.Group {
  return group(
    ...JUGGLE_COLORS.map((color) =>
      group(
        part(new THREE.SphereGeometry(0.036, 24, 18), toon(color)),
        part(new THREE.TorusGeometry(0.0362, 0.004, 8, 32), toon(FX.white), [0, 0, 0], [0.6, 0, 0]),
      ),
    ),
  )
}

/**
 * Three-ball cascade: every ball is thrown each turn and a half, always to the other hand. `slot` counts
 * the ball's throws; the fraction is where it is in the current one (flying, then carried back in).
 */
export function cascade(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.children.forEach((ball, i) => {
    const slot = (juggleTurns(progress) * 2 + i) / 3
    const cycle = slot - Math.floor(slot)
    // A ball changes hands every throw, and the three of them start on alternating hands.
    const from = (Math.floor(slot) + i) % 2 ? 1 : -1
    if (cycle < AIRBORNE) {
      const t = cycle / AIRBORNE
      ball.position.set(from * JUGGLE_HALF * (0.82 - 1.92 * t), 0.045 + 4 * JUGGLE_TOP * t * (1 - t), 0.02)
    } else {
      const t = (cycle - AIRBORNE) / (1 - AIRBORNE)
      ball.position.set(-from * JUGGLE_HALF * (1.1 - 0.28 * t), 0.045 - Math.sin(t * Math.PI) * 0.03, 0.02)
    }
    ball.rotation.set(time * 7 + i, time * 3, 0)
  })
}

export function buildCoin(): THREE.Group {
  const rim = part(new THREE.CylinderGeometry(0.028, 0.028, 0.005, 32), toon(FX.gold))
  const face = (y: number, turn: number) =>
    part(new THREE.ShapeGeometry(starShape(0.017, 0.0075)), toon(FX.goldDeep), [0, y, 0], [turn, 0, 0])
  return group(rim, face(0.0028, -Math.PI / 2), face(-0.0028, Math.PI / 2))
}

const COIN_TOP = 0.46
/** Up from the thumb, spinning, and back down onto the open palm. */
export function flipCoin(root: THREE.Object3D, { progress }: PropClock): void {
  const t = THREE.MathUtils.clamp((progress - 0.34) / 0.24, 0, 1)
  root.position.y += 4 * COIN_TOP * t * (1 - t)
  root.rotateX(t * Math.PI * 14)
}

const PILLAR_HEIGHT = 2.6
export function buildLevelUp(): THREE.Group {
  const fade = paint(128, (g, s) => {
    const light = g.createLinearGradient(0, s, 0, 0)
    light.addColorStop(0, withAlpha(FX.lemon, 0.95))
    light.addColorStop(0.35, withAlpha(FX.gold, 0.5))
    light.addColorStop(1, withAlpha(FX.gold, 0))
    g.fillStyle = light
    g.fillRect(0, 0, s, s)
  })
  const pillar = part(new THREE.CylinderGeometry(0.46, 0.46, PILLAR_HEIGHT, 40, 1, true), glow(FX.white, 0.42, fade), [
    0,
    PILLAR_HEIGHT / 2,
    0,
  ])
  const rings = [0, 1, 2].map(() =>
    part(new THREE.TorusGeometry(0.44, 0.007, 8, 64), glow(FX.lemon, 0.95), [0, 0, 0], [Math.PI / 2, 0, 0]),
  )
  return group(pillar, ...rings)
}

export function raisePillar(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.children.forEach((child, i) => {
    if (i === 0) {
      child.scale.set(1, stretch(progress, 0.36, 0.5), 1)
      child.position.y = (PILLAR_HEIGHT / 2) * child.scale.y
      return
    }
    const rise = (time * 0.55 + i / 3) % 1
    child.position.y = rise * 1.9
    child.scale.setScalar(1 - rise * 0.25)
  })
}

export function buildMicrophone(): THREE.Group {
  return group(
    part(new THREE.CylinderGeometry(0.0145, 0.0105, 0.13, 20), toon(FX.ink), [0, 0.005, 0]),
    part(new THREE.CylinderGeometry(0.0165, 0.0165, 0.01, 20), toon(FX.gold), [0, 0.074, 0]),
    part(new THREE.SphereGeometry(0.025, 22, 16), toon(FX.steel), [0, 0.095, 0]),
    part(new THREE.TorusGeometry(0.0253, 0.002, 6, 28), toon(FX.steelDeep), [0, 0.095, 0], [Math.PI / 2, 0, 0]),
  )
}

const CANOPY = 0.43
const SHAFT = 0.56
export function buildUmbrella(): THREE.Group {
  const umbrella = group(
    part(new THREE.CylinderGeometry(0.0045, 0.0045, SHAFT + 0.12, 10), toon(FX.steelDeep), [0, SHAFT / 2, 0]),
    part(new THREE.TorusGeometry(0.02, 0.007, 8, 18, Math.PI), toon(FX.wood), [0.02, -0.06, 0], [0, 0, Math.PI]),
    part(new THREE.ConeGeometry(0.007, 0.035, 10), toon(FX.steelDeep), [0, SHAFT + 0.075, 0]),
  )
  const slice = Math.PI / 4
  for (let i = 0; i < 8; i++) {
    const cloth = new THREE.SphereGeometry(CANOPY, 8, 10, i * slice, slice, 0, Math.PI * 0.34)
    // Flatter than a sphere, hanging from the tip of the shaft.
    cloth.translate(0, -CANOPY, 0)
    cloth.scale(1, 0.72, 1)
    const material = toon(i % 2 ? FX.white : FX.pink)
    material.side = THREE.DoubleSide
    umbrella.add(part(cloth, material, [0, SHAFT + 0.06, 0]))
  }
  return umbrella
}

export function buildBook(): THREE.Group {
  const book = group()
  for (const side of [1, -1]) {
    book.add(
      group(
        part(new THREE.BoxGeometry(0.1, 0.004, 0.14), toon(FX.violetDeep), [side * 0.052, 0, 0]),
        part(new THREE.BoxGeometry(0.094, 0.009, 0.13), toon(FX.cream), [side * 0.049, 0.006, 0]),
        // The covers face the viewer while she reads.
        part(
          new THREE.ShapeGeometry(starShape(0.024, 0.01)),
          toon(FX.gold),
          [side * 0.052, -0.003, 0],
          [Math.PI / 2, 0, 0],
        ),
      ),
    )
    book.children[book.children.length - 1].rotation.z = side * 0.22
  }
  return book
}

export function buildGamepad(): THREE.Group {
  const pad = group(part(new THREE.BoxGeometry(0.085, 0.02, 0.05), toon(FX.ink)))
  for (const side of [1, -1]) {
    pad.add(
      part(new THREE.CapsuleGeometry(0.017, 0.035, 6, 14), toon(FX.ink), [side * 0.05, -0.004, 0.012], [1.25, 0, 0]),
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 14), toon(FX.steelDeep), [side * 0.02, 0.014, 0.01]),
    )
  }
  const buttons = [FX.pink, FX.lemon, FX.mint, FX.sky]
  buttons.forEach((color, i) => {
    const angle = (i / 4) * Math.PI * 2
    pad.add(
      part(new THREE.SphereGeometry(0.004, 8, 6), toon(color), [
        0.044 + Math.cos(angle) * 0.009,
        0.012,
        -0.008 + Math.sin(angle) * 0.009,
      ]),
    )
  })
  return pad
}

export function buildMirrorBall(): THREE.Group {
  const tiles = paint(256, (g, s) => {
    const step = s / 16
    for (let i = 0; i < 256; i++) {
      const shade = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1
      g.fillStyle = shade > 0.72 ? FX.white : shade > 0.4 ? FX.steel : FX.steelDeep
      g.fillRect((i % 16) * step, Math.floor(i / 16) * step, step - 1.5, step - 1.5)
    }
  })
  return group(
    part(new THREE.SphereGeometry(0.1, 24, 16), new THREE.MeshBasicMaterial({ map: tiles })),
    part(new THREE.CylinderGeometry(0.002, 0.002, 0.4, 6), toon(FX.steelDeep), [0, 0.3, 0]),
  )
}

export function spinBall(root: THREE.Object3D, { time }: PropClock): void {
  root.rotation.y = time * 1.6
}
