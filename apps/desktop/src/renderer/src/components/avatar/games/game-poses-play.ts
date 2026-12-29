/** Driving, sports, tools, phones and everything else she does inside a game. Arm angles are solved by IK: keep the nine of an arm together. */
import { arms } from '../emotes/emote-track'

export const fistUp = arms(
  [-1.58, 0.89, 0.54, -0.21, 1.05, -0.17, -0.08, -0.76, 0.1],
  [0.9, 0.07, -1.31, -0.27, -1.94, 0.23, 0.07, 0.65, 0.18],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.14, headZ: -0.05 },
)
export const steerLeft = arms(
  [-0.54, 0.18, 1.01, -0.34, 1.53, 0.58, 0.23, -0.53, -0.08],
  [-0.44, -0.28, -1.4, -0.3, -0.77, -0.05, -0.11, -0.07, -0.18],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0.07, headZ: 0.1, headY: 0.12 },
)
export const carry = arms(
  [-0.29, 0.17, 1.31, -0.22, 1.33, 0.2, -0.53, -0.29, -0.17],
  [-0.29, -0.17, -1.31, -0.22, -1.33, -0.2, -0.53, 0.29, 0.17],
  { rightGrip: 0.12, leftGrip: 0.12, spineZ: 0, headX: 0.08 },
)
export const toolDown = arms(
  [-0.88, 0.16, 1.37, -0.39, 0.38, 0.25, 0.3, -0.68, -0.31],
  [0.3, -0.05, -1.32, -0.24, -1.86, 0.19, -0.09, 0.57, 0.02],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: 0, headX: 0.16, chestX: 0.09 },
)
export const jog = arms(
  [0.1, 0.1, 1.31, -0.24, 1.79, -0.21, 0.2, -0.34, 0.39],
  [0.1, -0.1, -1.31, -0.24, -1.79, 0.21, 0.2, 0.34, -0.39],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, chestX: 0.08 },
)
export const windup = arms(
  [0.03, -0.07, 0.22, -0.88, 1.94, -0.73, -0.76, -0.66, -0.24],
  [-0.72, -0.19, -0.83, -0.11, -1.36, -0.32, -0.39, 0.59, 0.21],
  { rightGrip: 0.85, leftGrip: 0.2, spineZ: 0, chestX: -0.08, spineY: -0.2 },
)
export const glide = arms(
  [-0.16, -0.38, 0.47, -0.38, 1.5, -0.42, 0.49, 0.04, 0.57],
  [-0.16, 0.38, -0.47, -0.38, -1.5, 0.42, 0.49, -0.04, -0.57],
  { rightGrip: 0.08, leftGrip: 0.08, spineZ: 0, headX: -0.05 },
)
export const deal = arms(
  [-1, 0.27, 1.32, 0.28, 0.03, 0, 0.22, -0.21, -0.5],
  [-0.36, 0.01, -1.33, 0.06, -1.66, -0.06, -0.19, 0.48, -0.06],
  { rightGrip: 0.3, leftGrip: 0.6, spineZ: 0, headX: 0.12, headY: -0.1 },
)
export const dribble = arms(
  [-0.2, 0.23, 0.94, 0.23, 0.98, -0.04, 0.71, -0.08, -0.36],
  [-0.04, 0.48, -1.17, 0.03, -1.86, 0.03, 0.07, 0.41, -0.16],
  { rightGrip: 0.08, leftGrip: 0.3, spineZ: 0, chestX: 0.08, headX: 0.04 },
)
export const drive = arms(
  [-0.53, 0.17, 1.17, -0.27, 1.19, 0.42, 0.18, -0.33, -0.02],
  [-0.28, -0.1, -0.77, -0.6, -1.13, 0.19, 0.09, 0.76, -0.33],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: -0.06, headX: -0.04, headY: 0.08 },
)
export const steerRight = arms(
  [-0.44, 0.28, 1.4, -0.3, 0.77, 0.05, -0.11, 0.07, 0.18],
  [-0.54, -0.18, -1.01, -0.34, -1.53, -0.58, 0.23, 0.53, 0.08],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: -0.07, headZ: -0.1, headY: -0.12 },
)
export const lift = arms(
  [-0.94, 1.39, 0.6, -0.64, 1.46, -0.7, -0.31, -0.42, -0.53],
  [-0.94, -1.39, -0.6, -0.64, -1.46, 0.7, -0.31, 0.42, 0.53],
  { rightGrip: 0.12, leftGrip: 0.12, spineZ: 0, headX: -0.18, chestX: -0.05 },
)
export const pointFar = arms(
  [-0.1, 1.06, 0.28, -0.52, 0.71, -0.33, 0.6, -0.12, 0.28],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.3, leftGrip: 0.4, spineZ: 0, headY: -0.12 },
)
export const hips = arms(
  [-0.18, 1.28, 0.47, 1, 1.89, 0.81, -0.05, -0.4, 0.45],
  [-0.18, -1.28, -0.47, 1, -1.89, -0.81, -0.05, 0.4, -0.45],
  { rightGrip: 0.4, leftGrip: 0.4, spineZ: 0, headX: -0.05, chestX: -0.05 },
)
export const release = arms(
  [-1.35, 0.6, 1.53, 0.03, 0.5, -0.03, 0.02, -0.6, -0.21],
  [0.75, -0.02, -1.2, -0.39, -1.67, 0.21, -0.17, 0.48, -0.59],
  { rightGrip: 0.15, leftGrip: 0.3, spineZ: 0, chestX: 0.09, spineY: 0.2 },
)
export const climbR = arms(
  [-1.48, 0.89, 0.66, -0.41, 0.94, 0.33, 0.02, -0.61, -0.31],
  [-0.35, -0.25, -1.08, -0.63, -1.64, -0.53, 0.37, 0.25, 0.09],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.2 },
)
export const chin = arms(
  [-0.31, 0.4, 1.26, -0.18, 2.21, -0.01, -0.75, -0.49, -0.13],
  [-0.27, -0.77, -1.2, 0.34, -1.4, 0.09, -0.23, 0.42, -0.25],
  { rightGrip: 0.6, leftGrip: 0.4, spineZ: 0, headX: 0.08, headZ: -0.1 },
)
export const hoop = arms(
  [-1.18, 1.24, 0.75, -0.14, 0.83, -0.55, 0.63, -0.24, -0.77],
  [-0.82, -1.08, -0.74, -0.76, -1.54, 0.13, -0.28, 0.15, 0.19],
  { rightGrip: 0.1, leftGrip: 0.15, spineZ: 0, headX: -0.18 },
)
export const fanMoney = arms(
  [-0.64, -0.16, 1.19, -0.06, 1.56, 0.03, -0.09, -0.48, 0.09],
  [-0.44, 0.1, -1.38, -1.05, -0.86, -0.74, -0.76, 0.65, -0.33],
  { rightGrip: 0.6, leftGrip: 0.15, spineZ: 0, headZ: 0.08, headX: -0.05 },
)
export const pad = arms(
  [-0.26, 0.33, 1.27, -0.19, 1.36, 0.19, 0.16, -0.44, -0.02],
  [-0.26, -0.33, -1.27, -0.19, -1.36, -0.19, 0.16, 0.44, 0.02],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: 0, headX: 0.18, chestX: 0.05 },
)
export const push = arms(
  [-0.91, 0.26, 1.39, 0.01, 0.9, 0.09, 0.54, -0.28, -0.78],
  [-0.91, -0.26, -1.39, 0.01, -0.9, -0.09, 0.54, 0.28, 0.78],
  { rightGrip: 0.05, leftGrip: 0.05, spineZ: 0, chestX: 0.08 },
)
export const phone = arms(
  [-0.53, 0.25, 1.32, -0.25, 1.45, 0.28, -0.25, -0.36, 0.37],
  [-0.47, -0.19, -1.11, -0.22, -1.39, -0.5, 0.09, 0.61, 0.3],
  { rightGrip: 0.5, leftGrip: 0.45, spineZ: 0, headX: 0.17 },
)
export const palmUp = arms(
  [-0.61, -0.61, 1.38, -0.6, 1.09, 0.81, -0.77, -0.31, 0.07],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.1, leftGrip: 0.4, spineZ: 0, headY: -0.1, headX: 0.05 },
)
export const guitar = arms(
  [-0.18, 0.21, 1.29, 0.11, 1.2, 0.11, 0.26, 0.13, 0.02],
  [-0.52, -0.04, -1.29, -0.74, -1.27, 0.21, -0.48, 0.52, -0.18],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: 0, headZ: -0.1, headX: 0.1 },
)
export const climbL = arms(
  [-0.35, 0.25, 1.08, -0.63, 1.64, 0.53, 0.37, -0.25, -0.09],
  [-1.48, -0.89, -0.66, -0.41, -0.94, -0.33, 0.02, 0.61, 0.31],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.2 },
)
export const binoculars = arms(
  [-0.54, 0.48, 0.52, -0.87, 2.38, 0.69, 0.75, -0.19, -0.25],
  [-0.54, -0.48, -0.52, -0.87, -2.38, -0.69, 0.75, 0.19, 0.25],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: 0, headX: -0.04 },
)
export const hug = arms(
  [-0.19, 0.22, 0.99, -0.04, 1.68, 0.14, -0.33, -0.59, 0.61],
  [-0.19, -0.22, -0.99, -0.04, -1.68, -0.14, -0.33, 0.59, -0.61],
  { rightGrip: 0.2, leftGrip: 0.2, spineZ: 0, headX: 0.14, headZ: 0.1 },
)
export const armsUp = arms(
  [-1.14, 0.73, 0.09, -0.7, 1.02, 0.11, -0.11, -0.79, 0.07],
  [-1.14, -0.73, -0.09, -0.7, -1.02, -0.11, -0.11, 0.79, -0.07],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: -0.12, chestX: -0.06 },
)
export const steer = arms(
  [-0.6, -0.1, 1.02, -0.02, 1.17, 0.56, -0.01, -0.17, -0.03],
  [-0.6, 0.1, -1.02, -0.02, -1.17, -0.56, -0.01, 0.17, 0.03],
  { rightGrip: 0.85, leftGrip: 0.85, spineZ: 0, headX: 0.03 },
)
export const keys = arms(
  [-0.59, 0.3, 0.92, 0.9, 0.79, 0.05, 0.23, -0.21, -0.51],
  [-0.48, -0.49, -0.96, 0.19, -0.78, -0.43, 0.6, 0.21, 0.55],
  { rightGrip: 0.35, leftGrip: 0.25, spineZ: 0, headX: 0.1, chestX: 0.06 },
)
export const toolUp = arms(
  [-1.26, 0.08, 0.57, -0.03, 1.68, -0.21, -0.76, -0.77, 0.44],
  [0.26, -0.13, -1.25, -0.36, -1.78, 0.08, -0.18, 0.55, 0.06],
  { rightGrip: 0.85, leftGrip: 0.4, spineZ: 0, headX: -0.02, chestX: -0.05 },
)
export const swipe = arms(
  [-0.53, 0.25, 1.32, -0.25, 1.45, 0.28, -0.25, -0.36, 0.37],
  [-0.7, -0.79, -1.11, -0.33, -1.19, -0.38, 0.06, 0.52, 0.23],
  { rightGrip: 0.5, leftGrip: 0.6, spineZ: 0, headX: 0.17 },
)
export const palmHigh = arms(
  [-1.2, 0.18, 1.49, -1.04, 1.48, 0.45, -0.52, 0.07, -0.75],
  [0.55, 0.17, -0.93, -0.12, -1.67, 0, -0.34, 0.76, -0.48],
  { rightGrip: 0.1, leftGrip: 0.4, spineZ: 0, headY: -0.12, headX: -0.1 },
)
export const scared = arms(
  [-0.38, 0.06, 1.34, -0.4, 2.05, 0.44, 0.76, -0.35, -0.75],
  [-0.38, -0.06, -1.34, -0.4, -2.05, -0.44, 0.76, 0.35, 0.75],
  { rightGrip: 0.25, leftGrip: 0.25, spineZ: 0, headX: -0.05, chestX: -0.1, leftShoulder: 0.12, rightShoulder: 0.12 },
)
export const cards = arms(
  [-0.37, 0.35, 1.27, -0.22, 1.32, 0.22, -0.04, -0.37, -0.24],
  [-0.36, 0.01, -1.33, 0.06, -1.66, -0.06, -0.19, 0.48, -0.06],
  { rightGrip: 0.6, leftGrip: 0.6, spineZ: 0, headX: 0.12 },
)
