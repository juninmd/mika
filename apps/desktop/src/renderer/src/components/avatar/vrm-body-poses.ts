import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { ArmPose } from './vrm-body-rig'
import { ACTIVITY_POSES } from './vrm-poses-activity'
import { MOOD_POSES } from './vrm-poses-mood'
import { SOCIAL_POSES } from './vrm-poses-social'

export const POSES: Record<VrmBodyAction, Partial<ArmPose>> = {
  ...SOCIAL_POSES,
  ...MOOD_POSES,
  ...ACTIVITY_POSES,
  'six-seven': {
    // Dances sway around a centred torso, not the resting contrapposto lean.
    spineZ: 0,
    leftUpperArm: -0.42,
    rightUpperArm: 0.42,
    leftLowerArm: 1.05,
    rightLowerArm: -1.05,
    leftLowerArmY: -0.48,
    rightLowerArmY: 0.48,
    leftUpperArmX: -0.34,
    rightUpperArmX: -0.34,
    leftHandX: 0.55,
    rightHandX: 0.55,
    leftGrip: 0.1,
    rightGrip: 0.1,
    chestX: -0.035,
  },
  floss: {
    spineZ: 0,
    leftUpperArm: -0.94,
    rightUpperArm: 0.94,
    leftLowerArm: 0.18,
    rightLowerArm: -0.18,
    leftUpperArmX: -0.32,
    rightUpperArmX: -0.32,
    leftGrip: 0.45,
    rightGrip: 0.45,
    chestX: -0.025,
  },
  'orange-justice': {
    spineZ: 0,
    leftUpperArm: -0.52,
    rightUpperArm: 0.52,
    leftLowerArm: 1.08,
    rightLowerArm: -1.08,
    leftLowerArmY: -0.35,
    rightLowerArmY: 0.35,
    leftUpperArmX: -0.28,
    rightUpperArmX: -0.28,
    leftGrip: 0.18,
    rightGrip: 0.18,
    leftUpperLegX: -0.16,
    rightUpperLegX: -0.16,
    leftLowerLegX: 0.24,
    rightLowerLegX: 0.24,
    hipsY: -0.04,
    chestX: -0.035,
  },
  // Katana raised upright before the face; `VrmKatana` turns the blade down and scatters it.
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
  // Short, tasteful groove: elbows bent at the sides; `addGroove` sways and bobs on the beat.
  groove: {
    leftUpperArm: -1.2,
    rightUpperArm: 1.2,
    leftUpperArmX: -0.45,
    rightUpperArmX: -0.45,
    leftLowerArm: -1.25,
    rightLowerArm: 1.25,
    leftLowerArmY: 0.35,
    rightLowerArmY: -0.35,
    leftGrip: 0.6,
    rightGrip: 0.6,
    spineZ: 0,
  },
}
