/** The coding desk's geometry: a small desk and an open laptop, in the gaming chair's paints and ink. */
import * as THREE from 'three'
import { box, Parts } from './vrm-gaming-chair-model'

const WIDTH = 0.92
const DEPTH = 0.42
const BOARD = 0.03
/** The board starts this far (m) before the keyboard centre, on her side. */
const EDGE = 0.135
const LAPTOP = { width: 0.34, depth: 0.23, lid: 0.205 }
/** Lean of the screen away from her (rad): low enough for her face to show over it. */
const LID_LEAN = 0.42
export const BADGE = { working: new THREE.Color('#8fe3ff'), waiting: new THREE.Color('#ffb84d') }

export interface CodingDeskModel {
  /** Origin on the desk's surface, at the centre of the keyboard. */
  top: THREE.Group
  /** One metre tall, origin on the floor: scaled to the height the board ends up at. */
  legs: THREE.Group
  screen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  /** The light on the lid, the only part of the screen side the owner sees. */
  badge: THREE.MeshBasicMaterial
  /** Never drawn: the space the open laptop takes up, easier to click than its thin parts. */
  grab: THREE.Mesh
}

const middle = DEPTH / 2 - EDGE

function buildLegs(): THREE.Group {
  const legs = new Parts()
  for (const side of [1, -1])
    legs.add('shell', box(0.045, 1, DEPTH - 0.08, 0.012), side * (WIDTH / 2 - 0.06), 0.5, middle)
  return legs.build('CodingDesk_Legs')
}

function buildLid(): Pick<CodingDeskModel, 'screen' | 'badge'> & { lid: THREE.Group } {
  const { width, lid: height } = LAPTOP
  const lid = new Parts().add('metal', box(width, height, 0.01, 0.004), 0, height / 2, 0).build('CodingDesk_Lid')
  const badge = new THREE.MeshBasicMaterial({ color: BADGE.working, toneMapped: false })
  const light = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), badge)
  light.position.set(0, height / 2, 0.0095)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.024, height - 0.024),
    new THREE.MeshBasicMaterial({ color: '#0d1321', toneMapped: false }),
  )
  // Turned to her: the viewer sees the back of the lid.
  screen.position.set(0, height / 2, -0.0095)
  screen.rotation.y = Math.PI
  lid.add(light, screen)
  return { lid, screen, badge }
}

export function buildCodingDesk(): CodingDeskModel {
  const { width, depth } = LAPTOP
  const top = new Parts()
    .add('padding', box(WIDTH, BOARD, DEPTH, 0.012), 0, -BOARD / 2, middle)
    .add('accent', box(WIDTH - 0.03, 0.01, 0.012, 0.004), 0, -BOARD / 2, middle + DEPTH / 2)
    .add('metal', box(width, 0.014, depth, 0.005), 0, 0.008, 0.03)
    .add('shell', box(width - 0.04, 0.004, 0.095, 0.0015), 0, 0.0165, 0.045)
    .build('CodingDesk_Top')
  const { lid, screen, badge } = buildLid()
  lid.position.set(0, 0.014, 0.03 + depth / 2)
  lid.rotation.x = LID_LEAN
  top.add(lid)
  const grab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, LAPTOP.lid + 0.04, depth + 0.12))
  grab.position.set(0, LAPTOP.lid / 2, 0.06)
  grab.visible = false
  top.add(grab)
  return { top, legs: buildLegs(), screen, badge, grab }
}
