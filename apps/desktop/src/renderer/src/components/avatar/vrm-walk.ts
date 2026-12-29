/** Takes her away from her spot and back: an emote says where she is, the feet (`FootPlant`) do the walking. */
import { easePose } from './vrm-keyframes'

/** Metres and radians away from her spot, facing the viewer. */
export interface Stroll {
  x: number
  z: number
  /** Turned step by step, on her feet. */
  turn: number
  /** Turned on the balls of both feet at once: a pirouette. */
  spin: number
  /** Metres off the floor, both feet: a jump. */
  lift?: number
}
export type Walk = (progress: number) => Stroll

const AXES = ['x', 'z', 'turn', 'spin', 'lift'] as const
const HOME: Readonly<Required<Stroll>> = { x: 0, z: 0, turn: 0, spin: 0, lift: 0 }
/** Seconds to walk back when the emote is cut short. */
const RETURN_SEC = 1

/** The same angle, by the short way round. */
const shortest = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

export class VrmWalk {
  readonly now: Required<Stroll> = { ...HOME }
  /** What was left of the previous walk when this one began; it fades away. */
  private readonly left: Required<Stroll> = { ...HOME }
  private take = -1
  private since = Number.POSITIVE_INFINITY

  /** `take` tells one run of an emote from the next; `goal` is `null` when nothing takes her anywhere. */
  advance(dt: number, take: number, goal: Readonly<Stroll> | null): Readonly<Required<Stroll>> {
    const to = goal ? { ...HOME, ...goal } : HOME
    const key = goal ? take : -1
    if (key !== this.take) this.changeCourse(key, to)
    this.since += Number.isFinite(dt) ? Math.max(0, dt) : 0
    const fading = 1 - easePose(this.since / RETURN_SEC)
    for (const axis of AXES) this.now[axis] = to[axis] + this.left[axis] * fading
    return this.now
  }

  private changeCourse(take: number, to: Readonly<Required<Stroll>>): void {
    for (const axis of AXES) {
      const gap = this.now[axis] - to[axis]
      this.left[axis] = axis === 'turn' || axis === 'spin' ? shortest(gap) : gap
    }
    this.take = take
    this.since = 0
  }

  /** How far she is turned away from the viewer (rad). */
  get turned(): number {
    return this.now.turn + this.now.spin
  }

  /** 1 facing the viewer … 0 with her back turned: there she looks where she goes. */
  get facing(): number {
    return easePose((Math.cos(this.turned) + 0.35) / 1.1)
  }
}
