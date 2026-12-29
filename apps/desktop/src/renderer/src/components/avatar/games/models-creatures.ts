/** Balls, lights and creatures. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, paint, part, toon } from '../props/prop-kit'

type Build = () => THREE.Object3D
const ball = (r: number, detail = 24): THREE.SphereGeometry =>
  new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7))

type BallKind = 'soccer' | 'basket' | 'tennis' | 'star' | 'capture'

const SKINS: Record<BallKind, (g: CanvasRenderingContext2D, s: number) => void> = {
  soccer: (g, s) => {
    g.fillStyle = FX.white
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.ink
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 6; c++) {
        g.beginPath()
        for (let k = 0; k < 5; k++) {
          const turn = (k / 5) * Math.PI * 2 - Math.PI / 2
          g.lineTo(
            ((c + (r % 2) * 0.5) / 6) * s + Math.cos(turn) * s * 0.035,
            ((r + 0.5) / 4) * s + Math.sin(turn) * s * 0.06,
          )
        }
        g.fill()
      }
  },
  basket: (g, s) => {
    g.fillStyle = FX.orange
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.ink
    g.fillRect(0, s * 0.49, s, s * 0.02)
    for (let c = 0; c < 4; c++) g.fillRect((c / 4) * s, 0, s * 0.012, s)
  },
  tennis: (g, s) => {
    g.fillStyle = FX.lemon
    g.fillRect(0, 0, s, s)
    g.strokeStyle = FX.white
    g.lineWidth = s * 0.03
    g.beginPath()
    for (let x = 0; x <= s; x += 4) g.lineTo(x, s * (0.5 + Math.sin((x / s) * Math.PI * 4) * 0.22))
    g.stroke()
  },
  star: (g, s) => {
    g.fillStyle = FX.orange
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.tomatoDeep
    for (const [x, y] of [
      [0.2, 0.42],
      [0.3, 0.42],
      [0.25, 0.54],
      [0.7, 0.42],
      [0.8, 0.42],
      [0.75, 0.54],
    ]) {
      g.beginPath()
      for (let k = 0; k < 10; k++) {
        const [turn, reach] = [(k / 10) * Math.PI * 2 - Math.PI / 2, k % 2 ? 0.4 : 1]
        g.lineTo(x * s + Math.cos(turn) * reach * s * 0.03, y * s + Math.sin(turn) * reach * s * 0.055)
      }
      g.fill()
    }
  },
  capture: (g, s) => {
    g.fillStyle = FX.tomato
    g.fillRect(0, 0, s, s * 0.47)
    g.fillStyle = FX.white
    g.fillRect(0, s * 0.53, s, s * 0.47)
    g.fillStyle = FX.ink
    g.fillRect(0, s * 0.46, s, s * 0.08)
  },
}

/** Centred on its own middle. */
export const sphere =
  (radius: number, kind: BallKind): Build =>
  () => {
    const skin = new THREE.MeshToonMaterial({ map: paint(512, SKINS[kind]) })
    const root = group(part(ball(radius, 32), skin))
    if (kind === 'capture')
      root.add(
        part(cylinder(radius * 0.3, radius * 0.3, 0.012, 20), toon(FX.ink), [0, 0, radius * 0.97], [Math.PI / 2, 0, 0]),
        part(
          cylinder(radius * 0.2, radius * 0.2, 0.018, 20),
          toon(FX.white),
          [0, 0, radius * 0.98],
          [Math.PI / 2, 0, 0],
        ),
      )
    return root
  }

/** Light without a body: a spell, a plasma shot, a soul. */
export const orb =
  (radius: number, color: string, core: string = FX.white): Build =>
  () =>
    group(
      part(ball(radius * 0.5, 16), glow(core, 0.95)),
      part(ball(radius * 0.75, 16), glow(color, 0.55)),
      part(ball(radius, 16), glow(color, 0.3)),
    )

export interface CritterSpec {
  size?: number
  ears?: 'round' | 'long' | 'pointy' | 'horns' | 'none'
  belly?: string
  eyes?: string
  angry?: boolean
  /** Colour of a pair of wings that flap by themselves (`flapping`). */
  wings?: string
}

type Ear = (side: number, s: number, skin: THREE.Material) => THREE.Object3D
const EARS: Partial<Record<NonNullable<CritterSpec['ears']>, Ear>> = {
  round: (side, s, skin) => part(ball(s * 0.3, 16), skin, [side * s * 0.72, s * 1.72, 0]),
  long: (side, s, skin) =>
    part(new THREE.CapsuleGeometry(s * 0.17, s * 0.8, 6, 12), skin, [side * s * 0.4, s * 2.2, 0], [0, 0, -side * 0.2]),
  pointy: (side, s, skin) =>
    part(new THREE.ConeGeometry(s * 0.26, s * 0.7, 14), skin, [side * s * 0.62, s * 1.85, 0], [0, 0, -side * 0.35]),
  horns: (side, s) =>
    part(
      new THREE.ConeGeometry(s * 0.15, s * 0.65, 12),
      toon(FX.cream),
      [side * s * 0.6, s * 1.8, 0],
      [0, 0, -side * 0.5],
    ),
}

function wing(side: number, s: number, color: string): THREE.Object3D {
  const sail = new THREE.Shape()
  sail.moveTo(0, 0)
  sail.quadraticCurveTo(s * 1.1, s * 1.5, s * 2.3, s * 1)
  sail.quadraticCurveTo(s * 1.9, s * 0.3, s * 1.75, -s * 0.2)
  sail.quadraticCurveTo(s * 1.3, s * 0.2, s * 1.1, -s * 0.3)
  sail.quadraticCurveTo(s * 0.6, s * 0.1, 0, -s * 0.2)
  const skin = toon(color)
  skin.side = THREE.DoubleSide
  const root = group(part(new THREE.ShapeGeometry(sail), skin))
  root.name = side < 0 ? 'wing-left' : 'wing-right'
  root.position.set(side * s * 0.8, s * 1.1, -s * 0.3)
  root.scale.x = side
  return root
}

/** Only the wings, for her own back; `flapping` moves them. */
export const angelWings =
  (color: string, size: number): Build =>
  () =>
    group(wing(-1, size, color), wing(1, size, color))

/** Round, with a face: a slime, a pet, a pudding of a monster. */
export const critter =
  (
    color: string,
    { size = 0.13, ears = 'none', belly, eyes = FX.ink, angry = false, wings }: CritterSpec = {},
  ): Build =>
  () => {
    const [skin, s] = [toon(color), size]
    const body = part(ball(s, 28), skin, [0, s * 0.9, 0])
    body.scale.set(1.08, 0.92, 1)
    const root = group(body)
    for (const side of [-1, 1]) {
      root.add(
        part(ball(s * 0.17, 14), toon(eyes), [side * s * 0.36, s * 1.05, s * 0.86]),
        part(ball(s * 0.06, 8), toon(FX.white), [side * s * 0.36 + s * 0.05, s * 1.12, s * 1.01]),
        part(ball(s * 0.2, 12), skin, [side * s * 0.45, s * 0.12, s * 0.35]),
      )
      if (angry)
        root.add(
          part(
            box(s * 0.42, s * 0.09, s * 0.08),
            toon(FX.ink),
            [side * s * 0.36, s * 1.32, s * 0.85],
            [0, 0, side * 0.45],
          ),
        )
      const ear = EARS[ears]?.(side, s, skin)
      if (ear) root.add(ear)
    }
    root.add(part(ball(s * 0.09, 10), toon(FX.ink), [0, s * 0.82, s * 0.98]))
    if (wings) for (const side of [-1, 1]) root.add(wing(side, s, wings))
    if (belly) root.add(part(ball(s * 0.72, 20), toon(belly), [0, s * 0.72, s * 0.36]))
    return root
  }

export interface FigureSpec {
  skin?: string
  shirt?: string
  pants?: string
  /** Colour of a helmet, a cap or hair. */
  top?: string
  brim?: boolean
  visor?: string
  size?: number
  /** Both arms out in front: a zombie, someone about to catch her. */
  reach?: boolean
}

/** A little block person facing the viewer: rivals, team mates, townsfolk. */
export const figure =
  ({
    skin = FX.dough,
    shirt = FX.steelDeep,
    pants = FX.ink,
    top,
    brim = false,
    visor,
    size = 0.7,
    reach = false,
  }: FigureSpec = {}): Build =>
  () => {
    const [flesh, cloth, legs] = [toon(skin), toon(shirt), toon(pants)]
    const root = group(
      part(box(0.26, 0.24, 0.26), flesh, [0, 0.86, 0]),
      part(box(0.28, 0.36, 0.15), cloth, [0, 0.55, 0]),
      part(box(0.03, 0.05, 0.01), toon(FX.ink), [-0.055, 0.87, 0.132]),
      part(box(0.03, 0.05, 0.01), toon(FX.ink), [0.055, 0.87, 0.132]),
    )
    for (const side of [-1, 1]) {
      const arm = group(
        part(box(0.1, 0.34, 0.12), cloth, [0, -0.13, 0]),
        part(box(0.1, 0.07, 0.12), flesh, [0, -0.32, 0]),
      )
      arm.position.set(side * 0.195, 0.71, 0)
      arm.rotation.x = reach ? -1.4 : 0
      root.add(part(box(0.125, 0.37, 0.14), legs, [side * 0.072, 0.185, 0]), arm)
    }
    if (top) root.add(part(box(0.285, 0.1, 0.285), toon(top), [0, 0.965, 0]))
    if (top && !brim) root.add(part(box(0.285, 0.16, 0.05), toon(top), [0, 0.9, -0.125]))
    if (top && brim) root.add(part(box(0.24, 0.022, 0.12), toon(top), [0, 0.925, 0.19]))
    if (visor) root.add(part(box(0.24, 0.075, 0.02), glow(visor, 0.95), [0, 0.87, 0.14]))
    root.scale.setScalar(size)
    return group(root)
  }
