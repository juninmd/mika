/** The minute before a festive date: she holds the clock, counts the last ten and jumps the new day in. */
import { currentCelebration } from '../../../lib/festive-stage'
import type { ArmPose } from '../vrm-body-rig'
import { bell, easePose, hop } from '../vrm-keyframes'
import { countdownChest, countdownUp } from './emote-holidays'
import { pomPomsUp } from './emote-play'
import { type EmoteMove, kneeBob } from './emote-track'

const WAIT = 60
const SECONDS = WAIT + 4.8
const at = (second: number): number => (second + WAIT) / SECONDS

/** Waiting is never still: weight from foot to foot, a look around, a bounce when she cannot help it. */
function wait(pose: ArmPose, second: number, amount: number): void {
  const eager = 0.6 + 0.4 * easePose((second + WAIT) / WAIT)
  pose.spineZ += Math.sin(second * 1.05) * 0.035 * amount * eager
  pose.headZ += Math.sin(second * 0.71 + 1) * 0.055 * amount
  pose.headY += Math.sin(second * 0.43) * 0.14 * amount
  pose.headX += (0.05 + Math.sin(second * 0.31 + 2) * 0.05) * amount
  const itch = bell((((second % 7.3) + 7.3) % 7.3) / 1.8)
  kneeBob(pose, (hop(second * 0.9) * 0.18 + itch * hop(second * 5.2) * 0.7) * amount * eager)
}

/** A nod and a dip on every number, deeper as it gets close. */
function countLast(pose: ArmPose, second: number, amount: number): void {
  const beat = bell((second - Math.floor(second)) / 0.55) * (0.55 + 0.45 * easePose((second + 10) / 10))
  pose.headX += beat * 0.13 * amount
  pose.spineZ += Math.sin(second * Math.PI) * 0.045 * amount
  kneeBob(pose, beat * amount)
}

/** A new year is written behind her: nothing to hold up, so the arms open wide instead. */
function openArms(pose: ArmPose, amount: number): void {
  for (const [key, up] of Object.entries({ ...pomPomsUp, rightGrip: 0.1, leftGrip: 0.1 }) as [keyof ArmPose, number][])
    pose[key] += (up - pose[key]) * amount
}

function midnight(pose: ArmPose, progress: number, amount: number): void {
  const second = progress * SECONDS - WAIT
  const last = easePose((second + 10.6) / 0.8)
  const party = easePose((second + 0.1) / 0.5)
  wait(pose, second, amount * (1 - last))
  countLast(pose, second, amount * last * (1 - party))
  if (currentCelebration()?.date === 'new-year') openArms(pose, amount * easePose((second + 0.15) / 0.6))
  pose.headZ += Math.sin(second * 5) * 0.06 * amount * party
  kneeBob(pose, hop(second * Math.PI * 1.5) * 1.15 * amount * party)
}

export const MIDNIGHT_EMOTE = {
  midnight: {
    seconds: SECONDS,
    track: [
      [at(-0.15), countdownChest],
      [at(0.45), countdownUp],
    ],
    life: midnight,
  },
} satisfies Record<string, EmoteMove>
