import type { VRM } from '@pixiv/three-vrm'
import type { BeatSample } from '../../lib/music-beat'

/** Peak offsets at a full beat pulse: a head nod, a shoulder rock and a small knee dip. */
const NOD = 0.12
const ROCK = 0.05
const DIP = 0.015

/** Adds the beat on top of the frame's pose; the body driver rewrites these bones every frame. */
export function applyBeat(vrm: VRM, beat: BeatSample): void {
  const pulse = beat.pulse
  if (!(pulse > 1e-3)) return
  const humanoid = vrm.humanoid
  const head = humanoid?.getNormalizedBoneNode('head')
  if (head) head.rotation.x += pulse * NOD
  const spine = humanoid?.getNormalizedBoneNode('spine')
  if (spine) spine.rotation.z += beat.side * pulse * ROCK
  vrm.scene.position.y -= pulse * DIP
}
