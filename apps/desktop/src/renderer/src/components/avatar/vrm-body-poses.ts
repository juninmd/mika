import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { EmoteMove } from './emotes/emote-track'
import { EMOTES } from './emotes/emotes'
import type { ArmPose } from './vrm-body-rig'
import { DANCE_POSES } from './vrm-dance-moves'
import { ACTIVITY_POSES } from './vrm-poses-activity'
import { MOOD_POSES } from './vrm-poses-mood'
import { SOCIAL_POSES } from './vrm-poses-social'

const emotePoses = Object.fromEntries(
  Object.entries<EmoteMove>(EMOTES).map(([name, emote]) => [name, emote.track[0][1]]),
) as Record<keyof typeof EMOTES, Partial<ArmPose>>

export const POSES: Record<VrmBodyAction, Partial<ArmPose>> = {
  ...SOCIAL_POSES,
  ...MOOD_POSES,
  ...ACTIVITY_POSES,
  senbonzakura: {
    rightUpperArm: 0.85,
    rightUpperArmX: -1.15,
    rightLowerArm: 2.2,
    rightLowerArmY: -0.6,
    rightGrip: 1,
    leftUpperArm: -1.3,
    headX: 0.04,
    chestX: 0.02,
  },
  ...DANCE_POSES,
  ...emotePoses,
}
