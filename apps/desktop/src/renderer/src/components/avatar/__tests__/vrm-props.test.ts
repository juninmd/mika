import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { EMOTE_BURSTS } from '../../../lib/emote-bursts'
import { type ScreenBurst, subscribeScreenBurst } from '../../../lib/screen-burst'
import { ACTION_FX } from '../props/action-fx'
import { buildJuggleBalls, cascade } from '../props/models-magic'
import { BODY_ACTION_SECONDS } from '../vrm-body-rig'
import { CameraHeadroom } from '../vrm-headroom'
import { VrmActionProps } from '../vrm-props'

/** Hands and head at chest height; the props only read where they are. */
function standingRig(): VRM {
  const scene = new THREE.Group()
  const at = { rightHand: [-0.3, 1.1, 0.1], leftHand: [0.3, 1.1, 0.1], head: [0, 1.4, 0] }
  const bones = new Map(
    Object.entries(at).map(([name, place]) => {
      const bone = new THREE.Object3D()
      bone.position.fromArray(place)
      scene.add(bone)
      return [name, bone]
    }),
  )
  return { scene, humanoid: { getNormalizedBoneNode: (name: string) => bones.get(name) ?? null } } as unknown as VRM
}

/** The full-body shot of `fitCamera`: the near plane sits almost two metres into the room. */
function fullBodyCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(30, 0.8, 1.8, 20)
  camera.position.set(0, 0.85, 3.4)
  camera.updateMatrixWorld(true)
  return camera
}

describe('objetos e respingos das animações', () => {
  let unsubscribe = () => {}
  afterEach(() => unsubscribe())

  // The tomato used to fly to 32 cm from the lens, behind the near plane: it vanished and nothing exploded.
  it('o tomate segue visível até a lente e explode uma única vez na tela', () => {
    const [scene, camera, bursts] = [new THREE.Scene(), fullBodyCamera(), [] as ScreenBurst[]]
    unsubscribe = subscribeScreenBurst((burst) => bursts.push(burst))
    const props = new VrmActionProps(scene, camera)
    props.attach(standingRig())
    const frames = Math.round(BODY_ACTION_SECONDS['throw-tomato'] * 60)
    const eye = new THREE.Vector3()
    let nearest = Number.POSITIVE_INFINITY
    for (let frame = 1; frame < frames; frame++) {
      props.update(1 / 60, 'throw-tomato', frame / frames)
      const tomato = scene.children[0]
      if (!tomato?.visible) continue
      nearest = Math.min(nearest, -camera.worldToLocal(eye.copy(tomato.position)).z)
      expect(nearest).toBeGreaterThan(camera.near)
      expect(bursts).toHaveLength(0)
    }
    expect(nearest).toBeLessThan(camera.near * 1.4)
    expect(bursts.map(({ id }) => id)).toEqual(['tomato'])
    props.update(1 / 60, undefined, 1)
    expect(scene.children).toHaveLength(0)
  })

  it('tudo o que ela arremessa tem um impacto na tela, depois de sair da mão', () => {
    const throwers = Object.entries(ACTION_FX).filter(([, fx]) => fx.throws)
    expect(throwers.length).toBeGreaterThan(0)
    for (const [action, fx] of throwers) {
      const hit = EMOTE_BURSTS[action as keyof typeof EMOTE_BURSTS]?.[0]?.at ?? 0
      expect(hit, action).toBeGreaterThan(fx.throws?.release ?? 1)
    }
  })

  it('nenhuma bolinha do malabarismo salta de lugar entre dois quadros', () => {
    const balls = buildJuggleBalls()
    const frames = Math.round(BODY_ACTION_SECONDS.juggle * 60)
    const last = balls.children.map(() => new THREE.Vector3())
    for (let frame = 0; frame <= frames; frame++) {
      cascade(balls, { progress: frame / frames, time: frame / 60 })
      balls.children.forEach((ball, i) => {
        if (frame > 0) expect(ball.position.distanceTo(last[i]), `bola ${i}, quadro ${frame}`).toBeLessThan(0.09)
        last[i].copy(ball.position)
      })
    }
  })

  it('a câmera recua para o guarda-chuva caber e volta exatamente ao enquadramento', () => {
    const [camera, headroom] = [fullBodyCamera(), new CameraHeadroom()]
    const framed = camera.position.clone()
    for (let i = 0; i < 120; i++) headroom.apply(camera, 0.34, 1 / 60)
    expect(camera.position.z).toBeGreaterThan(framed.z + 0.3)
    for (let i = 0; i < 300; i++) headroom.apply(camera, 0, 1 / 60)
    expect(camera.position.distanceTo(framed)).toBeLessThan(1e-9)
  })
})
