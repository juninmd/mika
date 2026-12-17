import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { AnimePostFx } from '../vrm-postfx'

function setup() {
  const renderer = {
    getDrawingBufferSize: (target: THREE.Vector2) => target.set(400, 700),
    getPixelRatio: () => 1,
    capabilities: { maxSamples: 4 },
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render: vi.fn(),
  }
  const scene = new THREE.Scene()
  const eye = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  eye.material.name = 'EyeIris'
  scene.add(eye, new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()))
  const fx = new AnimePostFx(renderer as unknown as THREE.WebGLRenderer, scene, new THREE.PerspectiveCamera())
  fx.trackGlow(scene)
  return { fx, renderer, scene }
}

/** Passes of the scene (glow target + main target) the GPU pays for; the last render call is the grade quad. */
function scenePasses(renderer: ReturnType<typeof setup>['renderer'], frames: (() => void)[]): number[] {
  return frames.map((frame) => {
    renderer.render.mockClear()
    frame()
    return renderer.render.mock.calls.length - 1
  })
}

describe('bloom cadence', () => {
  it('re-renders the emissive-only scene every other frame, so the scene is not drawn twice per frame', () => {
    const { fx, renderer } = setup()
    const passes = scenePasses(renderer, [() => fx.render(), () => fx.render(), () => fx.render(), () => fx.render()])
    expect(passes).toEqual([2, 1, 2, 1])
  })

  it('refreshes the glow right away after a resize or a new model, never showing a stale halo', () => {
    const { fx, renderer, scene } = setup()
    fx.render()
    fx.render()
    fx.syncSize()
    expect(scenePasses(renderer, [() => fx.render()])).toEqual([2])
    fx.render()
    fx.trackGlow(scene)
    expect(scenePasses(renderer, [() => fx.render()])).toEqual([2])
  })
})
