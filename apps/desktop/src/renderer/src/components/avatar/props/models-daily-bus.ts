/** The bus she stands in, and the strap she holds on to. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { named, rod, softBox, tube } from './models-daily-kit'
import { group, paint, part, toon } from './prop-kit'
import type { PropClock, Vec } from './prop-types'

const RAIL = 1.86
/** One lap of the town outside the bus window. */
const town = (): THREE.CanvasTexture => {
  const map = paint(512, (g, s) => {
    const sky = g.createLinearGradient(0, 0, 0, s)
    sky.addColorStop(0, FX.sky)
    sky.addColorStop(1, FX.waterLight)
    g.fillStyle = sky
    g.fillRect(0, 0, s, s)
    const houses = [FX.label, FX.dough, FX.violet, FX.mint, FX.orange, FX.pink, FX.seed, FX.water]
    houses.forEach((color, i) => {
      const [x, w, h] = [(i * s) / 8, s / 8 - 4, s * (0.3 + ((i * 37) % 5) * 0.09)]
      g.fillStyle = color
      g.fillRect(x, s - h, w, h)
      g.fillStyle = FX.flameCore
      for (let row = 0; row < 5; row++)
        for (const col of [0.2, 0.6]) g.fillRect(x + w * col, s - h + 18 + row * 42, w * 0.2, 20)
    })
  })
  map.wrapS = THREE.RepeatWrapping
  return map
}
/** The side of the bus behind her: panel, window with the town going by, rail and poles. */
export function buildBus(): THREE.Group {
  const view = named(
    'view',
    part(new THREE.PlaneGeometry(1.1, 0.66), new THREE.MeshBasicMaterial({ map: town() }), [0, 1.42, -0.335]),
  )
  const pole = (x: number) => rod([x, 0, 0.02], [x, RAIL, 0.02], 0.014, FX.gold)
  const seats = [-0.38, 0.38].flatMap((x) => [
    softBox(0.3, 0.42, 0.07, 0.03, FX.water, [x, 0.76, -0.27]),
    softBox(0.3, 0.07, 0.24, 0.03, FX.waterDeep, [x, 0.52, -0.16]),
  ])
  const pillar = (x: number) => softBox(0.05, 0.74, 0.04, 0.012, FX.cream, [x, 1.42, -0.32])
  return group(
    softBox(1.24, 1.1, 0.03, 0.01, FX.cream, [0, 0.55, -0.35]),
    softBox(1.24, 0.05, 0.05, 0.012, FX.rose, [0, 1.075, -0.33]),
    softBox(1.24, 0.12, 0.05, 0.012, FX.cream, [0, 1.8, -0.33]),
    softBox(1.24, 0.02, 0.62, 0.006, FX.steelDeep, [0, -0.012, -0.06]),
    view,
    pillar(-0.57),
    pillar(0),
    pillar(0.57),
    ...seats,
    pole(-0.5),
    pole(0.5),
    rod([-0.62, RAIL, 0.05], [0.62, RAIL, 0.05], 0.013, FX.gold),
  )
}
/** The bus brakes here: the town slows down with it. */
export const BRAKE = 0.5
export function rideBus(root: THREE.Object3D, { progress, time }: PropClock): void {
  const seconds = progress > 0 ? time / progress : 1
  const view = root.getObjectByName('view') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined
  const stopped = Math.min(1, Math.max(0, (progress - BRAKE) / 0.12))
  // Same speed on both sides of the stop: the position is continuous, only its pace changes.
  const travelled = progress < BRAKE ? progress : BRAKE + 0.04 * stopped + Math.max(0, progress - BRAKE - 0.16)
  if (view?.material.map) view.material.map.offset.x = travelled * seconds * 0.16
  root.position.y += Math.sin(time * 31) * 0.0014
}

const UP = new THREE.Vector3(0, 1, 0)
const hook = new THREE.Vector3()
/** Handle in the fist, strap up to the rail. */
export function buildStrap(): THREE.Group {
  const band = named('band', part(softBox(0.022, 1, 0.004, 0.001, FX.ink).geometry.translate(0, 0.5, 0), toon(FX.ink)))
  const bow: Vec[] = [
    [-0.052, 0, 0],
    [-0.04, 0.05, 0],
    [0, 0.085, 0],
    [0.04, 0.05, 0],
    [0.052, 0, 0],
  ]
  return group(band, group(tube(bow, 0.0085, FX.white), rod([-0.052, 0, 0], [0.052, 0, 0], 0.0095, FX.white)))
}
export function hangStrap(root: THREE.Object3D): void {
  hook.set(-0.15, RAIL, 0.05).sub(root.position)
  const length = hook.length()
  root.quaternion.setFromUnitVectors(UP, hook.normalize())
  const [band] = root.children
  band.position.y = 0.08
  band.scale.y = Math.max(0.01, length - 0.08)
}
