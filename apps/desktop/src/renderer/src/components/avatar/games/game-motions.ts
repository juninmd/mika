/** How the things of a game move: they turn, cross the scene, fall into place, fly at a target. */
import type * as THREE from 'three'
import type { PropClock, Vec } from '../props/prop-types'
import { bell, easePose } from '../vrm-keyframes'

export type Motion = (root: THREE.Object3D, clock: PropClock) => void

export const together =
  (...motions: readonly Motion[]): Motion =>
  (root, clock) => {
    for (const motion of motions) motion(root, clock)
  }

export const bob =
  (height = 0.03, rate = 0.8, phase = 0): Motion =>
  (root, { time }) => {
    root.position.y += Math.sin((time * rate + phase) * Math.PI * 2) * height
  }

/** Turns per second around its own upright axis. */
export const twirl =
  (rate = 0.5, phase = 0): Motion =>
  (root, { time }) => {
    root.rotation.y += (time * rate + phase) * Math.PI * 2
  }

export const roll =
  (rate = 0.5): Motion =>
  (root, { time }) => {
    root.rotation.z -= time * rate * Math.PI * 2
  }

export const orbit =
  (radius: number, rate = 0.25, phase = 0): Motion =>
  (root, { time }) => {
    const turn = (time * rate + phase) * Math.PI * 2
    root.position.x += Math.cos(turn) * radius
    root.position.z += Math.sin(turn) * radius * 0.75
  }

/** `[second, x, y, z]`: eased from one mark to the next, relative to where it was put. */
export const path =
  (marks: readonly (readonly [number, number, number, number])[]): Motion =>
  (root, { time }) => {
    const next = marks.findIndex(([at]) => at > time)
    const to = marks[next === -1 ? marks.length - 1 : next]
    const from = marks[next === -1 ? marks.length - 1 : Math.max(0, next - 1)]
    const share = to[0] === from[0] ? 1 : easePose((time - from[0]) / (to[0] - from[0]))
    root.position.x += from[1] + (to[1] - from[1]) * share
    root.position.y += from[2] + (to[2] - from[2]) * share
    root.position.z += from[3] + (to[3] - from[3]) * share
  }

/** Crosses the scene over and over from one side to the other; it grows in and shrinks out at the edges. */
export const passing =
  (from: number, to: number, every: number, phase = 0): Motion =>
  (root, { time }) => {
    const lap = (((time / every + phase) % 1) + 1) % 1
    root.position.x += from + (to - from) * lap
    root.scale.multiplyScalar(Math.max(0.001, easePose(lap / 0.12) * easePose((1 - lap) / 0.12)))
  }

/** On stage between two seconds only. */
export const between =
  (from: number, to = 99): Motion =>
  (root, { time }) => {
    root.scale.multiplyScalar(Math.max(0.001, easePose((time - from) / 0.28) * easePose((to - time) / 0.2)))
  }

/** Falls into place at this second and settles with a bounce. */
export const drop =
  (at: number, height = 1.4, seconds = 0.6): Motion =>
  (root, { time }) => {
    const t = Math.min(1, Math.max(0, (time - at) / seconds))
    root.position.y += height * (1 - t * t) + (t >= 1 ? bell((time - at - seconds) / 0.25) * 0.05 : 0)
    root.scale.multiplyScalar(Math.max(0.001, easePose((time - at) / 0.15)))
  }

/** A jolt at each of these seconds: a hit, a beat, a landing. */
export const jolt =
  (moments: readonly number[], height = 0.05): Motion =>
  (root, { time }) => {
    for (const at of moments) root.position.y += bell((time - at) / 0.3) * height
  }

/** Shaken at each of these seconds: a blow lands on it. */
export const struck =
  (moments: readonly number[], strength = 0.02): Motion =>
  (root, { time }) => {
    for (const at of moments) root.position.x += Math.sin((time - at) * 60) * bell((time - at) / 0.3) * strength
  }

export const rumble =
  (strength = 0.006): Motion =>
  (root, { time }) => {
    root.position.y += Math.sin(time * 51) * strength
    root.rotation.z += Math.sin(time * 37) * strength * 1.5
  }

/** Swells and shrinks: a light, a heart, a portal. */
export const throb =
  (share = 0.12, rate = 1): Motion =>
  (root, { time }) => {
    root.scale.multiplyScalar(1 + Math.sin(time * rate * Math.PI * 2) * share)
  }

/** Named parts that light up only for an instant at these seconds: a muzzle, an impact. */
export const flashing =
  (moments: readonly number[], name = 'flash', seconds = 0.14): Motion =>
  (root, { time }) => {
    const light = root.getObjectByName(name)
    if (!light) return
    const lit = Math.max(0, ...moments.map((at) => bell((time - at) / seconds)))
    light.visible = lit > 0.02
    light.scale.setScalar(Math.max(0.01, lit))
  }

/** Straight from one point to another, once per moment: bullets, balls, arrows. */
export const shot =
  (moments: readonly number[], from: Vec, to: Vec, seconds = 0.35, arc = 0): Motion =>
  (root, { time }) => {
    const at = moments.findLast((moment) => time >= moment)
    const t = at === undefined ? 2 : (time - at) / seconds
    if (t >= 1) {
      root.scale.multiplyScalar(0.001)
      return
    }
    root.position.x += from[0] + (to[0] - from[0]) * t
    root.position.y += from[1] + (to[1] - from[1]) * t + 4 * arc * t * (1 - t)
    root.position.z += from[2] + (to[2] - from[2]) * t
  }

/** Set at an angle, on top of whatever else turns it. */
export const turned =
  (x: number, y: number, z = 0): Motion =>
  (root) => {
    root.rotation.set(x, y, z, 'YXZ')
  }

/** From the sky to the floor over and over; it grows in at the top and is gone at the bottom. */
export const falling =
  (height: number, seconds: number, phase = 0): Motion =>
  (root, { time }) => {
    const lap = (time / seconds + phase) % 1
    root.position.y += height * (1 - lap)
    root.scale.multiplyScalar(Math.max(0.001, easePose(lap / 0.1) * easePose((1 - lap) / 0.08)))
  }

/** Tips over backwards at this second and is gone. */
export const felled =
  (at: number): Motion =>
  (root, { time }) => {
    const down = easePose((time - at) / 0.35)
    root.rotation.x -= down * 1.5
    root.scale.multiplyScalar(Math.max(0.001, 1 - easePose((time - at - 0.45) / 0.3)))
  }

/** Hops on the spot. */
export const hopping =
  (height = 0.08, rate = 1.8, phase = 0): Motion =>
  (root, { time }) => {
    root.position.y += Math.abs(Math.sin((time * rate + phase) * Math.PI)) * height
  }

/** Slides in from its side of the scene and stops at its place. */
export const entering =
  (at: number, from: number, seconds = 0.8): Motion =>
  (root, { time }) => {
    root.position.x += from * (1 - easePose((time - at) / seconds))
    root.scale.multiplyScalar(Math.max(0.001, easePose((time - at) / 0.25)))
  }

/** A door on its hinges. */
export const swungOpen =
  (at: number): Motion =>
  (root, { time }) => {
    root.rotation.y -= easePose((time - at) / 0.7) * 1.9
  }

/** Beats the wings of a critter that has them. */
export const flapping =
  (rate = 2.2): Motion =>
  (root, { time }) => {
    const beat = Math.sin(time * rate * Math.PI * 2) * 0.6
    const [left, right] = [root.getObjectByName('wing-left'), root.getObjectByName('wing-right')]
    if (left) left.rotation.set(0, beat, -beat * 0.4)
    if (right) right.rotation.set(0, -beat, beat * 0.4)
  }

/** The legs of a horse at a gallop, and the ride it gives. */
export const galloping =
  (rate = 1.7): Motion =>
  (root, { time }) => {
    const phase = time * rate * Math.PI * 2
    ;['front1', 'front-1', 'back1', 'back-1'].forEach((name, i) => {
      const leg = root.getObjectByName(name)
      if (leg) leg.rotation.x = Math.sin(phase + [0, 0.7, 3, 3.7][i]) * 0.55
    })
    root.position.y += Math.abs(Math.sin(phase / 2)) * 0.05
    root.rotation.x += Math.sin(phase) * 0.04
  }

/** A steering wheel facing the driver. */
export const steered = turned(-0.4, 0)
