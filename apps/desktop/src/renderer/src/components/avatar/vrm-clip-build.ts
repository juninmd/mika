/** Turns a loaded `.vrma` into a clip for this model, standing on the same spot as every other clip. */
import type { VRM } from '@pixiv/three-vrm'
import {
  createVRMAnimationHumanoidTracks,
  type VRMAnimation,
  VRMAnimationLoaderPlugin,
} from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** Whatever loaded is usable: one missing file never costs the other clips. */
export async function loadHumanoidClips(
  vrm: VRM,
  urls: Record<string, string>,
): Promise<{ clips: Map<string, THREE.AnimationClip>; failure?: Error }> {
  const clips = new Map<string, THREE.AnimationClip>()
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser))
  const entries = await Promise.allSettled(
    Object.entries(urls).map(async ([name, url]) => {
      const gltf = await loader.loadAsync(url)
      const animation = (gltf.userData.vrmAnimations as VRMAnimation[] | undefined)?.[0]
      if (animation) clips.set(name, humanoidClip(name, animation, vrm))
    }),
  )
  const failed = entries.find((entry) => entry.status === 'rejected')
  return { clips, failure: failed?.reason as Error | undefined }
}

function humanoidClip(name: string, animation: VRMAnimation, vrm: VRM): THREE.AnimationClip {
  const { rotation, translation } = createVRMAnimationHumanoidTracks(animation, vrm.humanoid, vrm.meta.metaVersion)
  const tracks: THREE.KeyframeTrack[] = [...rotation.values(), ...translation.values()]
  const clip = new THREE.AnimationClip(name, animation.duration, tracks)
  standAtOrigin(clip, vrm)
  return clip
}

/**
 * Each capture was recorded on its own spot of the stage (the idle loop 15 cm to one side), so every
 * crossfade dragged both feet across the floor. The opening stance of every clip now stands where the
 * model's rest stance does.
 */
function standAtOrigin(clip: THREE.AnimationClip, vrm: VRM): void {
  const hips = vrm.humanoid.getNormalizedBoneNode('hips')
  const track = clip.tracks.find((t) => t.name === `${hips?.name}.position`)
  if (!hips?.parent || !track) return
  const rest = stanceCentre(vrm, hips.parent)
  const mixer = new THREE.AnimationMixer(vrm.scene)
  mixer.clipAction(clip).play()
  mixer.update(0)
  const start = stanceCentre(vrm, hips.parent)
  mixer.stopAllAction()
  mixer.uncacheRoot(vrm.scene)
  for (let i = 0; i < track.values.length; i += 3) {
    track.values[i] += rest.x - start.x
    track.values[i + 2] += rest.z - start.z
  }
}

/** Midpoint of the feet in the hips' parent space. */
function stanceCentre(vrm: VRM, space: THREE.Object3D): THREE.Vector3 {
  const centre = new THREE.Vector3()
  const foot = new THREE.Vector3()
  vrm.scene.updateMatrixWorld(true)
  for (const name of ['leftFoot', 'rightFoot'] as const) {
    const node = vrm.humanoid.getNormalizedBoneNode(name)
    if (node) centre.addScaledVector(space.worldToLocal(node.getWorldPosition(foot)), 0.5)
  }
  return centre
}

/** First frame of every rotation track, by bone name: how far a gesture starts from the current pose. */
export function openingPose(clip: THREE.AnimationClip): Map<string, THREE.Quaternion> {
  const pose = new Map<string, THREE.Quaternion>()
  for (const track of clip.tracks) {
    const [bone, property] = track.name.split('.')
    if (bone && property === 'quaternion') pose.set(bone, new THREE.Quaternion().fromArray(track.values, 0))
  }
  return pose
}
