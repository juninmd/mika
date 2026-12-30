/** What she does for the photo, the moment the shutter closes, and where the lens is. */
import * as THREE from 'three'

type Frame = (camera: THREE.PerspectiveCamera, head: THREE.Vector3, hand: THREE.Vector3 | null) => void

export interface SelfiePose {
  action: string
  /** Seconds into the action. */
  at: number
  frame: Frame
}

export interface SelfieMood {
  face: string
  weight: number
}

/** The phone is in her outstretched hand, so the arm runs out of the picture. */
const fromHerHand =
  (fov: number, roll: number): Frame =>
  (camera, head, hand) => {
    const from = hand ?? new THREE.Vector3(head.x - 0.3, head.y + 0.1, head.z + 0.5)
    camera.fov = fov
    camera.near = 0.13
    camera.far = 20
    camera.position.set(head.x + (from.x - head.x) * 0.4, head.y + 0.16, Math.max(from.z, head.z + 0.42) + 0.3)
    camera.up.set(Math.sin(roll), Math.cos(roll), 0)
    camera.lookAt(head.x, head.y - 0.05, head.z)
  }

/** The phone leans on something and the timer runs: both hands are free. */
const onTimer =
  (distance: number, roll: number): Frame =>
  (camera, head) => {
    camera.fov = 34
    camera.near = 0.13
    camera.far = 20
    camera.position.set(head.x + 0.12, head.y + 0.04, head.z + distance)
    camera.up.set(Math.sin(roll), Math.cos(roll), 0)
    camera.lookAt(head.x, head.y - 0.12, head.z)
  }

export const SELFIE_POSES: Readonly<Record<string, SelfiePose>> = {
  'close-up': { action: 'selfie', at: 2.1, frame: fromHerHand(56, 0.05) },
  cheek: { action: 'selfie', at: 3.4, frame: fromHerHand(46, -0.06) },
  cheer: { action: 'selfie', at: 4.7, frame: fromHerHand(56, 0.06) },
  peace: { action: '22', at: 1.6, frame: onTimer(1.65, 0.03) },
  kiss: { action: 'blow-kiss', at: 1.2, frame: onTimer(1.3, 0.03) },
  wave: { action: 'wave', at: 0.8, frame: onTimer(1.6, -0.04) },
  'thumbs-up': { action: 'thumbs-up', at: 1.4, frame: onTimer(1.35, 0.04) },
  shy: { action: 'shy', at: 1.8, frame: onTimer(1.25, 0.06) },
}

export const SELFIE_MOODS: Readonly<Record<string, SelfieMood>> = {
  happy: { face: 'happy', weight: 0.42 },
  excited: { face: 'excited', weight: 0.9 },
  calm: { face: 'relaxed', weight: 0.4 },
  smug: { face: 'smug', weight: 0.35 },
  surprised: { face: 'surprised', weight: 0.6 },
  sad: { face: 'sad', weight: 0.75 },
}
