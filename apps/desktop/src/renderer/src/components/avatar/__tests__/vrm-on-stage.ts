import type * as THREE from 'three'
import { Scene, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { vi } from 'vitest'
import type { AcpDeskState } from '../../../lib/acp-avatar-cue'
import { VrmActionClock } from '../vrm-action-clock'
import { VrmBodyDriver } from '../vrm-body-driver'
import { VrmCodingDesk } from '../vrm-coding-desk'
import { VrmGamingChair } from '../vrm-gaming-chair'
import { lapOf, lookById } from '../vrm-look'
import { applyLookTints, stepVrm } from '../vrm-scene-setup'
import { DEFAULT_WIND_STRENGTH, SpringWind, windInto } from '../vrm-wind'
import { load, publicFile } from './vrm-in-node'

const FRAME = 1 / 60
const FILES = { original: 'mika', suave: 'mika-suave', haikara: 'mika-suave', mel: 'mika-mel', maid: 'mika-mel' }
export type Skin = keyof typeof FILES

/** The same draw of idle glances every run, and the captured clips read from disk instead of fetched. */
export function rehearsed(): () => void {
  let seed = 1
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    return this.parseAsync(publicFile(url.slice(url.indexOf('animations/'))), '')
  })
  return () => vi.restoreAllMocks()
}

/** A shipped skin with its real body, clothes, physics and chair, everything the app moves but the renderer. */
export async function onStage(skin: Skin) {
  const url = `mika/${FILES[skin]}.vrm`
  const { vrm } = await load(url)
  if (!vrm) throw new Error(`no VRM in ${url}`)
  const look = lookById(skin)
  applyLookTints(vrm.scene, look)
  const scene = new Scene()
  scene.add(vrm.scene)
  const props = scene.children.length
  const [body, chair, clock] = [new VrmBodyDriver(scene), new VrmGamingChair(scene), new VrmActionClock()]
  const desk = new VrmCodingDesk(scene)
  body.attach(vrm)
  await body.loadClips(vrm)
  const lap = lapOf(look, url)
  body.wear(vrm, lap)
  chair.attach(vrm, lap !== undefined)
  const wind = new SpringWind(vrm.springBoneManager?.joints ?? new Set())
  const breeze = { x: 0, y: 0, z: 0 }
  let elapsed = 0

  const step = () => {
    elapsed += FRAME
    clock.tick(FRAME)
    body.update(vrm, FRAME, elapsed, clock)
    chair.update(FRAME, clock, body.seated, body.desk.wanted)
    desk.update(elapsed, body.desk)
    windInto(breeze, elapsed, DEFAULT_WIND_STRENGTH)
    wind.apply(breeze)
    stepVrm(vrm, FRAME)
    scene.updateMatrixWorld(true)
  }
  return {
    vrm,
    chairOnScreen: () => scene.children.slice(props).find((node) => node.visible && node.name === 'GamingChair'),
    deskOnScreen: () => scene.children.slice(props).find((node) => node.visible && node.name === 'CodingDesk'),
    /** Sits her at the desk (or gets her up) and calls `look` on every frame. */
    code(state: AcpDeskState, frames: number, look: (frame: number) => void) {
      body.desk.wanted = state !== 'off'
      body.desk.waiting = state === 'waiting'
      body.desk.studying = state === 'studying'
      for (let frame = 0; frame < frames; frame++) {
        step()
        look(frame)
      }
    },
    at: (bone: Parameters<typeof vrm.humanoid.getRawBoneNode>[0]) =>
      vrm.humanoid.getRawBoneNode(bone)?.getWorldPosition(new Vector3()) ?? new Vector3(),
    wearing: (names: RegExp) => {
      const meshes: THREE.SkinnedMesh[] = []
      vrm.scene.traverseVisible((node) => {
        const mesh = node as THREE.SkinnedMesh
        if (mesh.isSkinnedMesh && names.test(mesh.name)) meshes.push(mesh)
      })
      return meshes
    },
    /** Settles into the idle, plays the action and calls `look` on every frame of it. */
    play(action: string, frames: number, look: (frame: number) => void) {
      for (let i = 0; i < 100; i++) step()
      clock.start(action)
      body.play(action)
      for (let frame = 0; frame < frames; frame++) {
        step()
        look(frame)
      }
    },
  }
}
