/** How her hand holds each mini-game tool and what it does with it when she plays. */
import type { AvatarTableTool } from '@mika/sdk/contracts'
import type { VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { buildChecker, buildPen, buildPlayedCard, buildRacket, circlePoint } from './table-tool-models'
import { type HandPose, rightHandTurn } from './vrm-arm-reach'
import { bell, easePose } from './vrm-keyframes'

/** Radius (arm lengths) of the "O" she writes, and the part of the move spent writing it. */
export const INK = { radius: 0.15, center: new THREE.Vector3(0.14, -0.1, 0.95), from: 0.2, to: 0.66 } as const

type Path = readonly (readonly [progress: number, pose: HandPose])[]

export interface TableToolSpec {
  build: () => THREE.Object3D
  /** Held between moves. Without it the tool only shows up for the move. */
  rest?: HandPose
  /** What the hand does while it waits for the player, in arm lengths. */
  waiting?: (seconds: number, out: THREE.Vector3) => THREE.Vector3
  seconds: number
  /** Where the hand holds it, in palms, and how it is turned there. `level` keeps it flat whatever the wrist does. */
  grip: THREE.Vector3
  turn: THREE.Quaternion | 'level'
  fingers: ReadonlyMap<VRMHumanBoneName, THREE.Quaternion>
  path: Path
  /** Squares it leaves and reaches, and when it is let go there. */
  carry?: { from?: THREE.Vector3; to: THREE.Vector3; release: number }
  writes?: boolean
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const pose = (at: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3): HandPose => ({
  at,
  turn: rightHandTurn(fingers, palm),
})

const JOINT_FLEX = { Proximal: 1, Intermediate: 1.25, Distal: 0.7 } as const
const bend = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))

/** Curl (rad) of index, middle, ring and little fingers, and how far the thumb closes over them. */
function grasp(
  curls: readonly [number, number, number, number],
  thumb: number,
): Map<VRMHumanBoneName, THREE.Quaternion> {
  const out = new Map<VRMHumanBoneName, THREE.Quaternion>([
    ['rightThumbMetacarpal', bend(0, -0.45 * thumb, 0.5 * thumb)],
    ['rightThumbProximal', bend(0, -0.5 * thumb, 0.25 * thumb)],
    ['rightThumbDistal', bend(0, -0.4 * thumb, 0)],
  ])
  for (const [i, finger] of (['Index', 'Middle', 'Ring', 'Little'] as const).entries()) {
    for (const [joint, flex] of Object.entries(JOINT_FLEX)) {
      out.set(`right${finger}${joint}` as VRMHumanBoneName, bend(0, 0, curls[i] * flex))
    }
  }
  return out
}

const PEN_REST = pose(v(0.1, -0.3, 0.72), v(0.55, 0.4, 0.7), v(0.6, -0.75, 0.1))
const PEN_WRITE = v(0.4, 0.3, 0.85)
const PEN_PALM = v(0.75, -0.6, -0.1)
const writing = (turn: number) => pose(circlePoint(v(0, 0, 0), turn, INK.radius).add(INK.center), PEN_WRITE, PEN_PALM)

const TAP_EVERY_SEC = 4.5
/** Two impatient taps in the air, then a pause. */
const penTaps = (seconds: number, out: THREE.Vector3) => {
  const beat = (seconds % TAP_EVERY_SEC) - (TAP_EVERY_SEC - 0.8)
  return out.set(0, -0.045 * (bell(beat / 0.36) + bell((beat - 0.4) / 0.36)), 0)
}

const pen: TableToolSpec = {
  build: buildPen,
  rest: PEN_REST,
  waiting: penTaps,
  seconds: 1.9,
  grip: v(-1.42, -0.42, 0.42),
  turn: new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), v(0.5, 0.62, 0.6).normalize()),
  fingers: grasp([0.55, 0.7, 0.95, 1.05], 0.8),
  path: [
    [0, PEN_REST],
    [INK.from, writing(0)],
    [INK.to, writing(1)],
    [0.76, writing(1)],
    [1, PEN_REST],
  ],
  writes: true,
}

const RACKET_REST = pose(v(0.02, -0.42, 0.6), v(0.75, 0.3, 0.55), v(0.55, 0, -0.8))
/** Side to side with a small bounce, like someone waiting for the ball. */
const racketReady = (seconds: number, out: THREE.Vector3) =>
  out.set(0.05 * Math.sin(seconds * 2.2), 0.022 * Math.cos(seconds * 4.4), 0)

const racket: TableToolSpec = {
  build: buildRacket,
  rest: RACKET_REST,
  waiting: racketReady,
  seconds: 0.62,
  grip: v(-0.8, -0.34, 0.08),
  turn: bend(Math.PI / 2, 0, 0),
  fingers: grasp([1.15, 1.25, 1.3, 1.35], 1),
  path: [
    [0, RACKET_REST],
    [0.24, pose(v(-0.28, -0.4, 0.5), v(0.1, 0.3, 1), v(0.95, 0, 0))],
    [0.62, pose(v(0.3, -0.3, 0.8), v(0.85, 0.6, 0.1), v(0.1, 0, -0.95))],
    [1, RACKET_REST],
  ],
}

const FROM = v(0.5, -0.32, 0.62)
const TO = v(0.12, -0.36, 0.86)
const PINCH = v(0.25, -0.85, 0.5)
const PINCH_PALM = v(0.3, -0.35, -0.9)
const above = (at: THREE.Vector3, up: number) => pose(at.clone().add(v(0, up, 0)), PINCH, PINCH_PALM)
const middle = FROM.clone().lerp(TO, 0.5)

const checker = (king: boolean): TableToolSpec => ({
  build: () => buildChecker(king),
  seconds: 2.1,
  grip: v(-1.95, -0.62, 0.3),
  turn: 'level',
  fingers: grasp([0.5, 0.55, 0.85, 0.95], 0.75),
  path: [
    [0.08, above(FROM, 0.12)],
    [0.2, above(FROM, 0)],
    [0.26, above(FROM, 0)],
    [0.42, above(middle, 0.26)],
    [0.58, above(TO, 0)],
    [0.68, above(TO, 0)],
    [0.82, above(TO, 0.2)],
  ],
  carry: { from: FROM, to: TO, release: 0.66 },
})

const SLAP = v(0.1, -0.36, 0.86)
const card: TableToolSpec = {
  build: buildPlayedCard,
  seconds: 1.5,
  grip: v(-1.75, -0.4, 0),
  turn: new THREE.Quaternion(),
  fingers: grasp([0.12, 0.12, 0.18, 0.25], 0.7),
  path: [
    [0, pose(v(0.45, -0.2, 0.6), v(0.6, 0.75, 0.3), v(0.1, 0.2, -1))],
    [0.32, pose(v(-0.02, 0.22, 0.78), v(0.1, 0.9, 0.35), v(0, 0.3, 0.9))],
    [0.48, pose(SLAP, v(0.12, 0, 1), v(0, -1, 0))],
    [0.64, pose(SLAP, v(0.12, 0, 1), v(0, -1, 0))],
    [0.86, pose(v(-0.1, -0.3, 0.7), v(0.15, 0.3, 1), v(0, -1, 0.2))],
  ],
  carry: { to: SLAP, release: 0.62 },
}

export const TABLE_TOOL_SPECS: Record<AvatarTableTool, TableToolSpec> = {
  pen,
  racket,
  checker: checker(false),
  king: checker(true),
  card,
}

/** The hand along a move; writing follows the circle instead of the straight line between two keys. */
export function handAt(spec: TableToolSpec, progress: number, out: HandPose): HandPose {
  const { path } = spec
  let next = path.findIndex(([at]) => at >= progress)
  if (next === -1) next = path.length - 1
  const [toAt, to] = path[next]
  const [fromAt, from] = path[Math.max(0, next - 1)]
  const share = toAt > fromAt ? easePose((progress - fromAt) / (toAt - fromAt)) : 1
  out.at.lerpVectors(from.at, to.at, share)
  out.turn.slerpQuaternions(from.turn, to.turn, share)
  const turn = spec.writes ? inkTurn(progress) : 0
  if (turn > 0 && turn < 1) circlePoint(out.at, turn, INK.radius).add(INK.center)
  return out
}

/** 0 before the pen touches, 1 with the "O" closed. */
export const inkTurn = (progress: number): number => easePose((progress - INK.from) / (INK.to - INK.from))
