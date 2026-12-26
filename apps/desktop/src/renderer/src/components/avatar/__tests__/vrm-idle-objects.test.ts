import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FESTIVE_PLAY } from '../../../lib/festive-calendar'
import { VrmActionClock } from '../vrm-action-clock'
import { VrmBodyDriver } from '../vrm-body-driver'

function fakeVrm(): VRM {
  const bones = new Map<string, THREE.Object3D>()
  const scene = new THREE.Object3D()
  const getNormalizedBoneNode = (name: string) => {
    const bone = bones.get(name) ?? new THREE.Object3D()
    bone.position.y = name === 'head' ? 1.4 : 1
    if (!bones.has(name)) scene.add(bone)
    bones.set(name, bone)
    return bone
  }
  return { scene, humanoid: { getNormalizedBoneNode } } as unknown as VRM
}

/** Coarse on purpose: these tests follow minutes of her day, not the motion of a joint. */
const STEP = 1 / 10

/** Names of the actions the clock ran by itself in so many seconds: the props on stage follow that clock. */
function watch(driver: VrmBodyDriver, seconds: number, idle = true): string[] {
  const [vrm, clock, seen] = [fakeVrm(), new VrmActionClock(), [] as string[]]
  let wasRunning = false
  for (let t = 0; t < seconds; t += STEP) {
    clock.tick(STEP)
    driver.update(vrm, STEP, t, clock, false, 0, idle)
    const running = clock.remaining > 0
    if (running && !wasRunning) {
      seen.push(clock.name)
      expect(clock.spontaneous).toBe(true)
    }
    wasRunning = running
  }
  return seen
}

afterEach(() => vi.restoreAllMocks())

// She used to sip cocoa and hug a plush that were not there: only the arms were told about the idle action.
describe('o que ela faz sozinha com um objeto', () => {
  it('põe o objeto em cena, como quando a pessoa escolhe a animação', () => {
    // The top of the draw is `drink`.
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    expect(watch(new VrmBodyDriver(new THREE.Scene()), 60)).toContain('drink')
  })

  it('no dia da data ela brinca com todos os objetos dela, a cada poucos minutos', () => {
    // Her ordinary draw stays on one idle pose, so only the date's own turns are counted.
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const driver = new VrmBodyDriver(new THREE.Scene())
    driver.setFestiveEmotes(FESTIVE_PLAY.christmas)
    const festive = watch(driver, 18 * 60).filter((name) =>
      (FESTIVE_PLAY.christmas as readonly string[]).includes(name),
    )
    expect(new Set(festive)).toEqual(new Set(FESTIVE_PLAY.christmas))
    expect(festive.length).toBeLessThanOrEqual(FESTIVE_PLAY.christmas.length + 1)
  })

  it('fica quieta quando as poses espontâneas estão desligadas', () => {
    const driver = new VrmBodyDriver(new THREE.Scene())
    driver.setFestiveEmotes(FESTIVE_PLAY.halloween)
    expect(watch(driver, 15 * 60, false)).toEqual([])
  })
})
