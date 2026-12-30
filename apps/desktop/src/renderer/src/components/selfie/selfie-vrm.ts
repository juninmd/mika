/** Her 3D model in front of the lens, posed in a stage of its own so the Mika on the desktop never blinks. */
import * as THREE from 'three'
import type { FestiveDate } from '../../lib/festive-calendar'
import { VrmAvatar } from '../avatar/vrm-adapter'
import type { VrmLook } from '../avatar/vrm-look'
import { newCanvas, PHOTO_HEIGHT, PHOTO_WIDTH, type SelfieScene } from './scene-kit'
import type { SelfieMood, SelfiePose } from './selfie-poses'

const STEP = 1 / 60
/** Milliseconds of posing before the Mika on the desktop gets the thread back for a frame. */
const TURN = 8

/** Not a timer: a hidden window slows those down to one a second. */
const letOthersRun = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

export interface Sitter {
  url: string
  look: VrmLook
  festive: FestiveDate | null
}

function edgeLight(scene: THREE.Scene, { rim, side }: SelfieScene['light']): void {
  for (const [x, power] of [
    [-side * 1.6, 1.1],
    [side * 1.4, 0.6],
  ] as const) {
    const light = new THREE.DirectionalLight(rim, power)
    light.position.set(x, 1.9, -2.2)
    scene.add(light)
  }
}

export async function photographVrm(
  { url, look, festive }: Sitter,
  pose: SelfiePose,
  mood: SelfieMood,
  light: SelfieScene['light'],
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  const avatar = new VrmAvatar(canvas, PHOTO_WIDTH, PHOTO_HEIGHT)
  try {
    avatar.setIdleEnabled(false)
    avatar.setWind(0.25)
    await avatar.load(url, look)
    avatar.setFestive(festive)
    edgeLight(avatar.scene, light)
    const aim = () => avatar.frameWith((camera, head) => pose.frame(camera, head, avatar.boneAt('rightHand')))
    aim()
    avatar.holdStill(avatar.camera.position)
    avatar.playAction(pose.action)
    avatar.setExpression(mood.face, mood.weight)
    let turn = performance.now()
    for (let time = 0; time < pose.at; time += STEP) {
      avatar.update(STEP)
      // The lens follows the hand up, and her eyes follow the lens.
      aim()
      avatar.holdStill(avatar.camera.position)
      if (performance.now() - turn < TURN) continue
      await letOthersRun()
      turn = performance.now()
    }
    avatar.render()
    const [picture, ctx] = newCanvas(PHOTO_WIDTH, PHOTO_HEIGHT)
    ctx.drawImage(canvas, 0, 0, PHOTO_WIDTH, PHOTO_HEIGHT)
    return picture
  } finally {
    avatar.dispose()
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
