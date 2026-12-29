/** The world of a game, painted on a card behind her: sky, scenery that wraps around sideways, and a plate of its floor. */

import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { cylinder, group, paint, part, toon } from '../props/prop-kit'
import type { PropClock, PropSpec } from '../props/prop-types'
import { type LayerKind, paintLayer } from './world-layers'

/** Metres. */
export const CARD = { width: 1.5, height: 1.96, y: 0.99, z: -0.62, round: 0.14 } as const
const PIXELS = 768
/** How much of the painted strip the card shows: the rest is what comes into view as it scrolls. */
const VIEW = 0.6

export interface World {
  /** Sky from top to horizon. */
  sky: readonly [string, string]
  /** Far to near: what it is, its colour and how high it stands (share of the card). */
  layers?: readonly (readonly [LayerKind, string, number?])[]
  floor: string
  /** Edge of the card: the light of that world. */
  rim?: string
  /** Strips per second the scenery runs past her; negative goes the other way. */
  scroll?: number
  /** When it scrolls (progress); all along without it. */
  moving?: readonly [number, number]
}

function cardShape(grow = 0): THREE.Shape {
  const [w, h, r] = [CARD.width / 2 + grow, CARD.height / 2 + grow, CARD.round + grow]
  const shape = new THREE.Shape()
  shape.moveTo(-w + r, -h)
  shape.lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
  shape.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r)
  shape.lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h)
  return shape
}

/** A flat card whose texture coordinates run 0..1 from corner to corner. */
export function cardGeometry(grow = 0): THREE.ShapeGeometry {
  const geometry = new THREE.ShapeGeometry(cardShape(grow), 10)
  const [position, uv] = [geometry.attributes.position, geometry.attributes.uv]
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / (CARD.width + grow * 2) + 0.5, position.getY(i) / (CARD.height + grow * 2) + 0.5)
  return geometry
}

/** Paint, not light: the picture keeps the colours it was painted with, whatever lamp she is under. */
export const flat = (
  map: THREE.Texture | null,
  color: string = FX.white,
  transparent = false,
): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color), transparent, toneMapped: false })

function strip(draw: (g: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const texture = paint(PIXELS, draw)
  texture.wrapS = THREE.RepeatWrapping
  texture.repeat.x = VIEW
  return texture
}

function paintSky(g: CanvasRenderingContext2D, size: number, [top, bottom]: World['sky']): void {
  const light = g.createLinearGradient(0, 0, 0, size)
  light.addColorStop(0, top)
  light.addColorStop(0.75, bottom)
  g.fillStyle = light
  g.fillRect(0, 0, size, size)
}

function buildWorld(world: World): THREE.Object3D {
  const layers = world.layers ?? []
  const far = strip((g, size) => {
    paintSky(g, size, world.sky)
    for (const layer of layers.slice(0, -1)) paintLayer(g, size, layer)
  })
  const near = strip((g, size) => {
    const last = layers.at(-1)
    if (last) paintLayer(g, size, last)
    g.fillStyle = world.floor
    g.fillRect(0, size * 0.93, size, size * 0.07)
  })
  const rim = part(cardGeometry(0.018), flat(null, world.rim ?? FX.white), [0, 0, -0.012])
  const back = part(cardGeometry(), flat(far))
  const front = part(cardGeometry(), flat(near, FX.white, true), [0, 0, 0.012])
  const card = group(rim, back, front)
  card.position.set(0, CARD.y, CARD.z)
  const plate = part(cylinder(0.5, 0.47, 0.05, 40), toon(world.floor), [0, -0.027, 0])
  return group(card, plate)
}

export function worldProp(world: World, animate?: PropSpec['animate']): PropSpec {
  const [from, to] = world.moving ?? [0, 1]
  let last = 0
  const scroll = (root: THREE.Object3D, { progress, time }: PropClock) => {
    const dt = Math.min(0.1, Math.max(0, time - last))
    last = time
    const speed = progress > from && progress < to ? (world.scroll ?? 0) : 0
    const [, back, front] = root.children[0].children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]
    const [far, near] = [back.material.map, front.material.map]
    if (far) far.offset.x += speed * dt * 0.35
    if (near) near.offset.x += speed * dt
    animate?.(root, { progress, time })
  }
  return { build: () => buildWorld(world), anchor: 'floor', hold: 'upright', from: 0.02, to: 0.98, animate: scroll }
}
