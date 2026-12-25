import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FESTIVE_EMOTES } from '../../../lib/festive-calendar'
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

/** Names of the actions the clock ran by itself in so many seconds: the props on stage follow that clock. */
function watch(driver: VrmBodyDriver, seconds: number, idle = true): string[] {
  const [vrm, clock, seen] = [fakeVrm(), new VrmActionClock(), [] as string[]]
  let wasRunning = false
  for (let t = 0; t < seconds; t += 1 / 30) {
    clock.tick(1 / 30)
    driver.update(vrm, 1 / 30, t, clock, false, 0, idle)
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

  it('no dia da data ela brinca com os dois objetos dela, com minutos entre uma vez e outra', () => {
    const driver = new VrmBodyDriver(new THREE.Scene())
    driver.setFestiveEmotes(FESTIVE_EMOTES.christmas)
    const festive = watch(driver, 25 * 60).filter((name) =>
      (FESTIVE_EMOTES.christmas as readonly string[]).includes(name),
    )
    expect(new Set(festive)).toEqual(new Set(FESTIVE_EMOTES.christmas))
    expect(festive.length).toBeLessThanOrEqual(5)
  })

  it('fica quieta quando as poses espontâneas estão desligadas', () => {
    const driver = new VrmBodyDriver(new THREE.Scene())
    driver.setFestiveEmotes(FESTIVE_EMOTES.halloween)
    expect(watch(driver, 15 * 60, false)).toEqual([])
  })
})
