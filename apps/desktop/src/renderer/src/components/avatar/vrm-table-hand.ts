import type { AvatarTableTool } from '@mika/sdk/contracts'
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type SpringState, springTo } from './damped-spring'
import { disposeTree } from './props/prop-kit'
import { buildInk, buildTile, drawInk } from './table-tool-models'
import { handAt, INK, inkTurn, TABLE_TOOL_SPECS, type TableToolSpec } from './table-tool-motion'
import { ArmReach, type HandPose } from './vrm-arm-reach'
import { easePose } from './vrm-keyframes'

/** Picking up a tool for the whole match is calm; a move has to be up before its first key. */
const RAISE_OMEGA = 5
const MOVE_OMEGA = 14
const YIELD_OMEGA = 10
/** The "O" stays in the air this long after the pen leaves it. */
const INK_LINGERS_SEC = 1.5
/** Head turn toward what the hand does, at the height of the move. */
const LOOK = { pitch: 0.14, yaw: -0.1 }
const TILE_OPACITY = 0.6

interface Tool {
  name: AvatarTableTool
  spec: TableToolSpec
  root: THREE.Object3D
  /** From the wrist to the point the moves are drawn for, in hand space (m). */
  lead: THREE.Vector3
}

const spot = new THREE.Vector3()
const wrist = new THREE.Quaternion()

/** Seen from 0 to 1 and back, with soft ends. */
const shows = (progress: number, from: number, to: number) =>
  Math.min(easePose((progress - from) / 0.1), easePose((to - progress) / 0.1))

/**
 * What she plays the mini-games with: a pen that writes her mark, a racket that hits, a piece or a card
 * she puts down. A held layer over the right arm, like the truco fan on the left one.
 */
export class VrmTableHand {
  private vrm?: VRM
  private arm: ArmReach | null = null
  private tool?: Tool
  /** Picked for the match; a piece or a card is only in her hand while it moves. */
  private kept: AvatarTableTool | null = null
  /** Seconds into the move; `undefined` between moves. */
  private moving?: number
  private waited = 0
  /** How much of the waiting shows: fades around a move, or the hand would jump into it. */
  private readonly patience: SpringState = { value: 0, velocity: 0 }
  private readonly raise: SpringState = { value: 0, velocity: 0 }
  private readonly pose: HandPose = { at: new THREE.Vector3(), turn: new THREE.Quaternion() }
  private readonly tiles: THREE.Mesh[] = []
  private ink?: ReturnType<typeof buildInk>
  private inkAge = 0

  constructor(private readonly scene: THREE.Scene) {}

  attach(vrm: VRM): void {
    this.vrm = vrm
    this.arm = ArmReach.from(vrm)
  }

  /** The tool of the open match; `null` when the table closes. */
  keep(tool: AvatarTableTool | null): void {
    this.kept = tool
    if (tool) this.take(tool)
  }

  /** She plays: the pen writes, the racket hits, the piece or the card goes to its square. */
  move(tool: AvatarTableTool): void {
    this.take(tool)
    if (!this.tool) return
    this.moving = 0
    this.clearInk()
  }

  get holding(): boolean {
    return this.kept !== null || this.moving !== undefined
  }

  private take(name: AvatarTableTool): void {
    if (!this.arm || this.tool?.name === name) return
    this.drop()
    const spec = TABLE_TOOL_SPECS[name]
    const root = spec.build()
    root.name = `table-${name}`
    root.visible = false
    this.scene.add(root)
    const lead = spec.grip.clone().multiplyScalar(this.arm.palm)
    const tip = root.getObjectByName('pen-tip')
    if (tip && spec.turn !== 'level') lead.add(tip.position.clone().applyQuaternion(spec.turn))
    this.tool = { name, spec, root, lead }
  }

  private drop(): void {
    if (this.tool) disposeTree(this.tool.root)
    this.tool = undefined
    for (const tile of this.tiles.splice(0)) disposeTree(tile)
    this.moving = undefined
  }

  private get progress(): number {
    return this.moving === undefined || !this.tool ? 0 : this.moving / this.tool.spec.seconds
  }

  /**
   * Call after the body pose is written and before `vrm.update()`. A gesture takes the arm between moves;
   * a move wins over it. An emote with its own object (`handsFull`) always wins.
   */
  hold(dt: number, gesturing: boolean, handsFull: boolean): void {
    const { tool, arm } = this
    if (!tool || !arm) return
    this.advance(tool, dt)
    const weight = this.lift(tool, dt, gesturing, handsFull)
    if (weight < 0.002 && this.moving === undefined && this.kept !== tool.name) {
      this.drop()
      return
    }
    if (weight < 0.001) return
    handAt(tool.spec, this.progress, this.pose)
    this.wait(tool.spec, dt)
    arm.blend(this.pose, tool.lead, tool.spec.fingers, weight)
    this.look(weight)
  }

  private lift(tool: Tool, dt: number, gesturing: boolean, handsFull: boolean): number {
    const playing = this.moving !== undefined && !this.leaving(tool)
    const resting = this.kept === tool.name && !gesturing
    const up = !handsFull && (playing || resting)
    const omega = playing ? MOVE_OMEGA : up ? RAISE_OMEGA : YIELD_OMEGA
    return springTo(this.raise, up ? 1 : 0, omega, dt)
  }

  private wait({ waiting }: TableToolSpec, dt: number): void {
    if (!waiting) return
    this.waited += dt
    const share = springTo(this.patience, this.moving === undefined ? 1 : 0, RAISE_OMEGA, dt)
    this.pose.at.addScaledVector(waiting(this.waited, spot), share)
  }

  private advance(tool: Tool, dt: number): void {
    if (this.moving === undefined) return
    this.moving += dt
    if (this.moving >= tool.spec.seconds) this.moving = undefined
  }

  /** The piece is on its square: the arm goes home while the square fades. */
  private leaving({ spec }: Tool): boolean {
    return !spec.rest && this.progress > spec.path[spec.path.length - 1][0]
  }

  private look(weight: number): void {
    const head = this.vrm?.humanoid.getNormalizedBoneNode('head')
    if (!head || this.moving === undefined) return
    const share = shows(this.progress, 0, 0.9) * weight
    head.rotation.x += LOOK.pitch * share
    head.rotation.y += LOOK.yaw * share
  }

  /** Call after `vrm.update()`, so the hand's world transform is current. */
  update(dt: number): void {
    this.fadeInk(dt)
    const { tool, arm } = this
    if (!tool || !arm) return
    const { spec, root } = tool
    const released = spec.carry && this.progress > spec.carry.release
    if (!released) {
      arm.gripInto(root.position, root.quaternion, spec.grip)
      if (spec.turn === 'level') arm.turnInto(root.quaternion, wrist.identity())
      else root.quaternion.multiply(spec.turn)
    }
    const size = spec.rest ? THREE.MathUtils.smoothstep(this.raise.value, 0.35, 0.85) : this.carried(spec)
    root.visible = size > 0.01
    root.scale.setScalar(Math.max(0.001, size))
    this.lightTiles(arm, spec)
    if (spec.writes) this.write(arm)
  }

  private carried(spec: TableToolSpec): number {
    if (this.moving === undefined) return 0
    // Put down, it no longer depends on the arm; in the hand it goes away with it.
    const inHand = this.progress < (spec.carry?.release ?? 1) ? easePose(this.raise.value * 1.6) : 1
    return Math.min(inHand, shows(this.progress, 0.04, 1))
  }

  private lightTiles(arm: ArmReach, spec: TableToolSpec): void {
    const { carry } = spec
    if (!carry) return
    const squares = [carry.to, carry.from].filter((at) => at !== undefined)
    while (this.tiles.length < squares.length) {
      const tile = buildTile()
      this.scene.add(tile)
      this.tiles.push(tile)
    }
    const landed =
      easePose((this.progress - carry.release + 0.1) / 0.08) - easePose((this.progress - carry.release) / 0.2)
    squares.forEach((at, i) => {
      const tile = this.tiles[i]
      arm.pointInto(tile.position, spot.copy(at)).y -= 0.008
      const [from, to] = i === 0 ? [0.22, 1] : [0.02, 0.62]
      const lit = this.moving === undefined ? 0 : shows(this.progress, from, to)
      ;(tile.material as THREE.MeshBasicMaterial).opacity = lit * TILE_OPACITY
      tile.visible = lit > 0.01
      tile.scale.setScalar(1 + (i === 0 ? landed * 0.35 : 0))
    })
  }

  private write(arm: ArmReach): void {
    const turn = this.moving === undefined ? 0 : inkTurn(this.progress)
    if (turn <= 0) return
    if (!this.ink) {
      this.ink = buildInk(INK.radius * arm.length)
      this.scene.add(this.ink)
      this.inkAge = 0
    }
    if (this.inkAge > 0) return
    arm.pointInto(this.ink.position, INK.center)
    arm.turnInto(this.ink.quaternion, wrist.identity())
    drawInk(this.ink, turn)
  }

  /** Written, it floats up a little and thins out. */
  private fadeInk(dt: number): void {
    if (!this.ink) return
    if (this.moving !== undefined && this.progress < INK.to) return
    this.inkAge += dt
    const gone = easePose(this.inkAge / INK_LINGERS_SEC)
    this.ink.material.opacity = 1 - gone
    this.ink.position.y += gone * dt * 0.12
    if (gone >= 1) this.clearInk()
  }

  private clearInk(): void {
    if (this.ink) disposeTree(this.ink)
    this.ink = undefined
    this.inkAge = 0
  }

  dispose(): void {
    this.drop()
    this.clearInk()
  }
}
