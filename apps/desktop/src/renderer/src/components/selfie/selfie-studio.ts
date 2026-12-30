/** One photo of Mika, from what the model asked for to a JPEG. Loaded only when she takes one. */
import type { SelfieRequest } from '@mika/sdk/contracts'
import { takeAvatarSnapshot } from '../../lib/avatar-snapshot'
import type { FestiveDate } from '../../lib/festive-calendar'
import { isSpriteModelPath } from '../avatar/sprite-engine'
import { isVrmModelPath, parseVrmModelPath } from '../avatar/vrm-look'
import { resolveVrmAssetUrl } from '../live2d/live2d-loader'
import type { SelfieScene } from './scene-kit'
import { cutOut } from './selfie-cutout'
import { develop, seeded } from './selfie-darkroom'
import { SELFIE_MOODS, SELFIE_POSES } from './selfie-poses'
import { SELFIE_SCENES } from './selfie-scenes'
import { photographVrm } from './selfie-vrm'

const JPEG_QUALITY = 0.92

export interface Wardrobe {
  modelPath: string
  festive: FestiveDate | null
}

async function photographSprite(modelPath: string): Promise<HTMLCanvasElement> {
  const image = new Image()
  image.src = modelPath
  await image.decode()
  return cutOut(image, image.naturalWidth, image.naturalHeight, modelPath.includes('pixel'))
}

function photographStage(): HTMLCanvasElement {
  const stage = takeAvatarSnapshot()
  if (!stage) throw new Error('the avatar is not on screen')
  return cutOut(stage, stage.width, stage.height, false)
}

async function subject({ pose, mood }: SelfieRequest, { modelPath, festive }: Wardrobe, light: SelfieScene['light']) {
  if (isSpriteModelPath(modelPath)) return photographSprite(modelPath)
  if (!isVrmModelPath(modelPath)) return photographStage()
  const sheet = SELFIE_POSES[pose]
  const face = SELFIE_MOODS[mood]
  if (!sheet || !face) throw new Error(`unknown pose or mood: ${pose}, ${mood}`)
  const { url, look } = parseVrmModelPath(modelPath)
  return photographVrm({ url: resolveVrmAssetUrl(url), look, festive }, sheet, face, light)
}

export async function takeSelfie(request: SelfieRequest, wardrobe: Wardrobe): Promise<string> {
  const scene = SELFIE_SCENES[request.scene]
  if (!scene) throw new Error(`unknown place: ${request.scene}`)
  const photo = develop(await subject(request, wardrobe, scene.light), scene, seeded(Date.now()))
  return photo.toDataURL('image/jpeg', JPEG_QUALITY)
}
