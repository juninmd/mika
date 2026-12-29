/** Aiming, blades, bows, spells and fists. Arm angles are solved by IK: keep the nine of an arm together. */
import { arms } from '../emotes/emote-track'

export const aimRifle = arms(
  [0.13, -0.15, 1.16, 0.08, 2.28, -0.11, -0.27, -0.61, 0.26],
  [-0.73, -0.17, -1.19, -0.84, -0.9, -0.65, -0.77, 0.76, -0.46],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headY: 0.25, headX: 0.04, chestX: 0.04 },
)
export const hipRifle = arms(
  [0.43, 0.07, 1.39, -0.24, 1.7, -0.19, -0.1, 0.03, 0.15],
  [-0.41, -0.35, -1.27, -0.82, -0.91, -0.64, -0.77, 0.53, -0.13],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headY: 0.05, chestX: 0.03 },
)
export const reload = arms(
  [0.32, -0.03, 1.29, -0.13, 2.14, 0.03, -0.18, -0.4, -0.25],
  [-0.15, -0.61, -1.28, -0.13, -1.23, -0.03, -0.16, 0.1, -0.05],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: 0.2, headY: 0.05 },
)
export const aimScope = arms(
  [-0.25, 0.12, 0.96, 0.14, 2.23, -0.19, -0.56, -0.76, 0.14],
  [-1.19, 0.32, -1.09, -0.5, -0.58, -0.74, -0.76, 0.77, -0.46],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headY: 0.3, headX: 0.08, headZ: 0.1, chestX: 0.06 },
)
export const aimPistol = arms(
  [-1.04, 0.29, 1.48, -0.48, 0.82, 0.44, -0.01, -0.39, -0.13],
  [-0.76, -0.42, -1.36, -0.36, -1.17, -0.31, 0.05, 0.46, -0.11],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: 0.03, chestX: 0.03 },
)
export const sideArm = arms(
  [-1.07, 0.31, 1.15, -0.07, 0.77, -0.13, -0.35, -0.39, -0.09],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.85, leftGrip: 0.3, spineZ: 0, headY: -0.15, spineY: 0.12 },
)
export const guard = arms(
  [-0.3, 0.23, 1.35, -0.2, 1.34, 0.2, -0.47, -0.3, -0.21],
  [-0.56, -0.58, -1.41, -0.34, -0.68, -0.51, -0.02, 0.11, 0.47],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.03 },
)
export const overhead = arms(
  [-1.32, 0.8, 0.36, -0.99, 1.07, 0.52, -0.74, -0.76, 0.61],
  [-0.78, -0.97, -0.44, -0.26, -1.69, 0.71, -0.74, 0.75, -0.09],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.08, chestX: -0.08 },
)
export const chop = arms(
  [-0.95, 0.64, 1.53, -0.3, 0.17, 0.14, -0.3, -0.36, -0.37],
  [-0.67, -0.24, -1.43, 0.09, -0.48, -0.28, -0.5, 0.35, 0.35],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: 0.16, chestX: 0.12 },
)
export const bladeOut = arms(
  [-0.27, 0.02, 0.87, -0.73, 1.17, -0.12, -0.29, -0.77, 0.14],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: 0, headY: -0.12, spineY: -0.12 },
)
export const bladeIn = arms(
  [-1.11, 0.57, 1.56, 0.26, 0.68, 0.34, -0.16, -0.54, -0.33],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: 0, headY: 0.12, spineY: 0.14 },
)
export const bladeUp = arms(
  [-1.34, 0.62, 0, -0.77, 0.93, 0.64, -0.76, -0.79, 0.13],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: 0, headX: -0.12, chestX: -0.06 },
)
export const shieldUp = arms(
  [0, -0.26, 0.98, -0.46, 1.33, 0.2, -0.46, -0.47, -0.01],
  [-0.71, -0.45, -0.83, -0.18, -0.89, -0.69, -0.65, -0.08, -0.62],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.03 },
)
export const shieldStab = arms(
  [-1.14, 0.19, 1.14, -0.14, 0.45, 0.62, -0.3, -0.78, -0.37],
  [-0.35, -0.07, -0.72, -0.28, -1.09, -0.46, -0.59, -0.06, -0.77],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.05, spineY: 0.12 },
)
export const bowDraw = arms(
  [-0.28, -0.15, 0.97, 0.2, 2.38, -0.18, -0.69, -0.76, 0.19],
  [-0.67, -0.19, -0.79, -0.41, -1.17, -0.01, -0.41, 0.5, -0.3],
  { rightGrip: 0.6, leftGrip: 0.85, spineZ: 0, headY: 0.35, headZ: 0.04 },
)
export const castUp = arms(
  [-1.14, 0.6, -0.09, -0.96, 0.85, 0.67, -0.68, -0.78, -0.22],
  [-0.63, 0.23, -1.39, -0.78, -1.45, 0.27, -0.76, 0.49, 0.09],
  { rightGrip: 0.85, leftGrip: 0.1, spineZ: 0, headX: -0.12, chestX: -0.05 },
)
export const castFront = arms(
  [-1.01, 0.68, 1.07, -0.48, 0.66, 0.52, -0.75, -0.77, -0.16],
  [0.2, 0.33, -1.15, -0.55, -1.6, -0.17, 0.05, 0.63, 0.11],
  { rightGrip: 0.85, leftGrip: 0.1, spineZ: 0, headX: 0.02, chestX: 0.03, spineY: 0.1 },
)
export const box = arms(
  [-0.38, 0.14, 1.15, -0.28, 1.95, 0.28, -0.21, -0.63, -0.31],
  [-0.38, -0.14, -1.15, -0.28, -1.95, -0.28, -0.21, 0.63, 0.31],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.05, headX: 0.05 },
)
export const punchR = arms(
  [-1.51, 0.75, 1.7, -0.19, 0.26, 0.12, 0.61, -0.21, -0.38],
  [-0.38, -0.14, -1.15, -0.28, -1.95, -0.28, -0.21, 0.63, 0.31],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, spineY: 0.22, chestX: 0.07 },
)
export const punchL = arms(
  [-0.38, 0.14, 1.15, -0.28, 1.95, 0.28, -0.21, -0.63, -0.31],
  [-1.51, -0.75, -1.7, -0.19, -0.26, -0.12, 0.61, 0.21, 0.38],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, spineY: -0.22, chestX: 0.07 },
)
export const upper = arms(
  [-1.85, 0.25, 1.46, -1.2, 0.44, 0.83, -0.1, -0.02, 0.07],
  [0.2, 0.18, -1.27, -0.23, -1.82, -0.23, 0.02, 0.38, 0.3],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.12, chestX: -0.08, spineY: 0.18 },
)
export const chargeHip = arms(
  [0.4, -0.12, 1.41, -0.36, 1.54, -0.1, -0.31, 0.02, 0.06],
  [-0.71, -0.64, -1.58, 0.02, -0.73, -0.61, -0.34, -0.1, 0.46],
  { rightGrip: 0.2, leftGrip: 0.2, spineZ: 0, spineY: -0.25, headY: 0.18, chestX: 0.05 },
)
export const blast = arms(
  [-1.19, -0.56, 1.67, -0.58, -0.02, 0.14, -0.32, -0.08, -0.77],
  [-1.19, 0.56, -1.67, -0.58, 0.02, -0.14, -0.32, 0.08, 0.77],
  { rightGrip: 0.08, leftGrip: 0.08, spineZ: 0, chestX: 0.08 },
)
export const staff = arms(
  [-0.22, -0.05, 1.33, -0.24, 1.62, -0.22, -0.07, -0.39, 0.17],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.85, leftGrip: 0.35, spineZ: 0, headZ: 0.05 },
)
export const staffUp = arms(
  [-1.45, 0.18, 0.44, -0.44, 1.29, 0.72, -0.77, -0.77, 0.41],
  [-0.7, 0.34, -1.43, -0.7, -1.61, 0.09, -0.51, 0.5, 0.36],
  { rightGrip: 0.85, leftGrip: 0.08, spineZ: 0, headX: -0.1, chestX: -0.05 },
)
export const dualDown = arms(
  [-0.03, 0.2, 0.91, -0.42, 0.94, 0.17, -0.55, -0.75, -0.02],
  [-0.03, -0.2, -0.91, -0.42, -0.94, -0.17, -0.55, 0.75, 0.02],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.06 },
)
export const dualCross = arms(
  [-0.69, 0.73, 1.28, -0.28, 1.04, 0.15, 0.37, -0.52, -0.32],
  [-0.69, -0.73, -1.28, -0.28, -1.04, -0.15, 0.37, 0.52, 0.32],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.07 },
)
export const dualUp = arms(
  [-0.5, 0.31, 0.37, -0.91, 1.36, -0.1, -0.76, -0.79, 0.75],
  [-0.5, -0.31, -0.37, -0.91, -1.36, 0.1, -0.76, 0.79, -0.75],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.08, chestX: -0.06 },
)
export const swingBack = arms(
  [-0.07, -0.21, 1.21, -0.75, 1.92, -0.55, -0.39, -0.75, -0.42],
  [-0.34, 0.12, -1.3, -0.19, -1.66, -0.21, 0.16, 0.53, 0.04],
  { rightGrip: 0.85, leftGrip: 0.3, spineZ: 0, spineY: -0.25, headY: 0.15 },
)
export const swingThrough = arms(
  [-1.8, 0.56, 1.8, -0.39, 0.83, 0.56, 0, -0.75, -0.25],
  [0.3, 0.33, -1.31, -0.53, -1.89, -0.08, 0.07, 0.67, -0.27],
  { rightGrip: 0.85, leftGrip: 0.3, spineZ: 0, spineY: 0.25, headY: 0.05 },
)
