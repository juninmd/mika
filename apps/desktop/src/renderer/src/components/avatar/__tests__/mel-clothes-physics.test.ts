import { createVRMAnimationClip } from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VrmActionClock } from '../vrm-action-clock'
import { VrmBodyDriver } from '../vrm-body-driver'
import { IDLE_CLIP } from '../vrm-clips'
import { lapOf, lookById } from '../vrm-look'
import { stepVrm } from '../vrm-scene-setup'
import { DEFAULT_WIND_STRENGTH, SpringWind, windInto } from '../vrm-wind'
import { crossings, load, pierces, publicFile, skinnedPositions, surfaceOf } from './vrm-in-node'

/**
 * Owner's complaint (2026-12-24): fix all of Mika Mel's physics. Seated, both legs came out through the
 * skirt, and the ponytail sank into the cardigan in a third of the gestures. The real file, pose and spring
 * bones run here, because no single weight or radius says whether cloth and body end up in the same place.
 */
const FRAME = 1 / 60

type Model = Awaited<ReturnType<typeof mel>>

async function mel() {
  const { vrm } = await load('mika/mika-mel.vrm')
  if (!vrm) throw new Error('asset sem VRM')
  const meshes: THREE.SkinnedMesh[] = []
  vrm.scene.traverse((node) => {
    if ((node as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(node as THREE.SkinnedMesh)
  })
  return { vrm, wearing: (names: RegExp) => meshes.filter((mesh) => names.test(mesh.name)) }
}

/** Leg vertices that ended up outside the skirt: the way from the bone to the leg's surface crosses cloth. */
function legsThrough({ vrm, wearing }: Model, skirt: RegExp): number {
  vrm.scene.updateMatrixWorld(true)
  const cloth = wearing(skirt).map(surfaceOf)
  const legs = skinnedPositions(wearing(/^Haru_Stockings$/)[0])
  const bones = (['left', 'right'] as const).map((side) =>
    (['UpperLeg', 'LowerLeg', 'Foot'] as const).map(
      (part) =>
        vrm.humanoid.getRawBoneNode(`${side}${part}`)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(),
    ),
  )
  const segments = bones.flatMap(([hip, knee, foot]) => [new THREE.Line3(hip, knee), new THREE.Line3(knee, foot)])
  let through = 0
  for (let i = 0; i < legs.length; i += 3 * 40) {
    const skin = new THREE.Vector3().fromArray(legs, i)
    const axis = segments
      .map((segment) => segment.closestPointToPoint(skin, true, new THREE.Vector3()))
      .reduce((near, point) => (point.distanceTo(skin) < near.distanceTo(skin) ? point : near))
    if (pierces(axis, skin, cloth)) through++
  }
  return through
}

const BACK_OF_HAND = 0.015

/** Knuckles with cloth right above them: a resting hand has the skirt under it, not over it. */
function handsUnder({ vrm, wearing }: Model, skirt: RegExp): number {
  vrm.scene.updateMatrixWorld(true)
  const cloth = wearing(skirt).map(surfaceOf)
  return (['left', 'right'] as const).filter((side) => {
    const hand = vrm.humanoid.getRawBoneNode(`${side}MiddleProximal`)
    if (!hand) throw new Error('mão ausente')
    const knuckle = hand.getWorldPosition(new THREE.Vector3())
    knuckle.y += BACK_OF_HAND
    return pierces(knuckle, knuckle.clone().setY(knuckle.y + 0.15), cloth)
  }).length
}

/** The strands of skirt that hang in front of the lap, across her body, in hip space. */
function frontTips({ vrm }: Model): { name: string; x: number }[] {
  vrm.scene.updateMatrixWorld(true)
  const hips = vrm.humanoid.getRawBoneNode('hips')
  return [...(vrm.springBoneManager?.joints ?? [])]
    .filter(({ bone, child }) => /SkirtSpring/.test(bone.name) && child?.children.length === 0)
    .map(({ bone }) => ({ name: bone.name, at: bone.getWorldPosition(new THREE.Vector3()) }))
    .map(({ name, at }) => ({ name, at: hips?.worldToLocal(at) ?? at }))
    .filter(({ at }) => at.z > 0.1 && Math.abs(at.x) < 0.1)
    .map(({ name, at }) => ({ name, x: at.x }))
    .sort((a, b) => a.x - b.x)
}

/** Plays the action as the app does, over the captured idle loop and in the usual breeze, `from` frames into her idle sway. */
async function play(
  action: string,
  from: number,
  look: (model: Model, seconds: number) => void,
  skin = 'mel',
): Promise<void> {
  const model = await mel()
  const driver = new VrmBodyDriver(new THREE.Scene())
  const clock = new VrmActionClock()
  driver.attach(model.vrm)
  await driver.loadClips(model.vrm)
  driver.wear(model.vrm, lapOf(lookById(skin), 'mika-mel.vrm'))
  const wind = new SpringWind(model.vrm.springBoneManager?.joints ?? new Set())
  const breeze = { x: 0, y: 0, z: 0 }
  for (let frame = -from; frame < 180; frame++) {
    if (frame === 0) driver.play(action)
    driver.update(model.vrm, FRAME, (frame + from) * FRAME, clock)
    windInto(breeze, (frame + from) * FRAME, DEFAULT_WIND_STRENGTH)
    wind.apply(breeze)
    stepVrm(model.vrm, FRAME)
    if (frame >= 0 && frame % 10 === 0) look(model, frame * FRAME)
  }
}

describe('física da roupa da Mika Mel', () => {
  // The clips are fetched by URL; the same files are read from disk here.
  beforeEach(() => {
    // Idle glances and fidgets are drawn at random: the same draw every run, or a failure can't be repeated.
    let seed = 1
    vi.spyOn(Math, 'random').mockImplementation(() => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    })
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
      // Only the idle loop plays under these actions; building the other captures would triple the run.
      if (!url.includes(IDLE_CLIP)) return Promise.resolve({ userData: {} } as GLTF)
      return this.parseAsync(publicFile(url.slice(url.indexOf('animations/'))), '')
    })
    return () => vi.restoreAllMocks()
  })

  // The sway she sits down from decides how the cloth is moving: a knee came through from some and not others.
  it.each([
    ['Mel', 'sitting', 60, /^Haru_Skirt(Ruffle)?$/],
    ['Mel', 'sitting', 300, /^Haru_Skirt(Ruffle)?$/],
    ['Maid', 'sitting', 300, /^Outfit_Maid_Skirt$/],
    ['Mel', 'orange-justice', 60, /^Haru_Skirt(Ruffle)?$/],
  ])('%s: as pernas ficam dentro da saia em %s (quadro %i)', { timeout: 30_000 }, async (_, action, from, skirt) => {
    let worst = 0
    await play(action, from, (model) => {
      worst = Math.max(worst, legsThrough(model, skirt))
    })
    expect(worst).toBe(0)
  })

  it.each([
    ['mel', /^Haru_Skirt(Ruffle)?$/],
    ['maid', /^Outfit_Maid_(Skirt|Apron)/],
  ])(
    '%s: sentada, as mãos pousam sobre a saia em vez de sumir dentro dela',
    { timeout: 30_000 },
    async (skin, skirt) => {
      const under: number[] = []
      await play(
        'sitting',
        60,
        (model, seconds) => {
          if (seconds >= 2) under.push(handsUnder(model, skirt))
        },
        skin,
      )
      expect(under.length).toBeGreaterThan(0)
      expect(Math.max(...under)).toBe(0)
    },
  )

  it('sentada, as tiras da frente da saia não se cruzam nem viram do avesso', { timeout: 30_000 }, async () => {
    let across: string[] = []
    let crossed = 0
    await play('sitting', 290, (model, seconds) => {
      const tips = frontTips(model)
      if (seconds === 0) across = tips.map(({ name }) => name)
      const x = across.flatMap((name) => tips.find((tip) => tip.name === name)?.x ?? [])
      crossed += x.filter((at, i) => i > 0 && at < x[i - 1] - 0.01).length
    })
    expect(across.length).toBeGreaterThanOrEqual(3)
    expect(crossed).toBe(0)
  })

  // The side locks hung straight down through the knit: every gesture, and even standing still, hid their tips.
  it.each([
    ['o rabo de cavalo', /TailSpring/, 'Clapping'],
    ['as mechas laterais', /LockSpring/, 'Clapping'],
    ['as mechas laterais', /LockSpring/, 'Blush'],
    ['as mechas laterais', /LockSpring/, 'Surprised'],
  ])('%s: cai por cima do cardigã, não por dentro dele (%s em %s)', { timeout: 30_000 }, async (_, hair, clip) => {
    const { vrm, wearing } = await mel()
    const { vrmAnimations } = await load(`animations/${clip}.vrma`)
    if (!vrmAnimations?.[0]) throw new Error('clipe ausente')
    const mixer = new THREE.AnimationMixer(vrm.scene)
    mixer.clipAction(createVRMAnimationClip(vrmAnimations[0], vrm)).play()
    let inside = 0
    for (let frame = 1; frame <= 180; frame++) {
      mixer.update(FRAME)
      stepVrm(vrm, FRAME)
      if (frame % 15 === 0) inside += crossings(vrm, hair, wearing(/^Haru_(Cardigan|Blouse)$/))
    }
    expect(inside).toBe(0)
  })
})
