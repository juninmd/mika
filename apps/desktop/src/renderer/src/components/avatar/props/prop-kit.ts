import * as THREE from 'three'
import type { Vec } from './prop-types'

export const toon = (color: string, opacity = 1): THREE.MeshToonMaterial =>
  new THREE.MeshToonMaterial({ color: new THREE.Color(color), transparent: opacity < 1, opacity })

/**
 * Light, not paint: adds to what is behind it. The canvas is see-through, so light over empty space barely
 * raises the alpha: with plain additive blending a yellow beam on a dark window turns olive.
 */
export const LIGHT = {
  transparent: true,
  depthWrite: false,
  toneMapped: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.SrcAlphaFactor,
  blendDstAlpha: THREE.OneFactor,
} as const

export const glow = (color: string, opacity = 1, map?: THREE.Texture): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    map: map ?? null,
    ...LIGHT,
    opacity,
  })

export function part(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec = [0, 0, 0],
  rotation: Vec = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  return mesh
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const root = new THREE.Group()
  for (const child of children) root.add(child)
  return root
}

export const box = (x: number, y: number, z: number): THREE.BoxGeometry => new THREE.BoxGeometry(x, y, z)
export const cylinder = (top: number, bottom: number, height: number, sides = 24): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(top, bottom, height, sides)

/** Turned on a lathe: `[radius, height]` from the bottom up. */
export const turned = (profile: readonly (readonly [number, number])[], segments = 24): THREE.LatheGeometry =>
  new THREE.LatheGeometry(
    profile.map(([radius, height]) => new THREE.Vector2(radius, height)),
    segments,
  )

export function paint(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (g) draw(g, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function disposeTree(root: THREE.Object3D): void {
  root.parent?.remove(root)
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      ;(material as THREE.MeshBasicMaterial).map?.dispose()
      material.dispose()
    }
  })
}

/** The same, with the profile rounded into a curve: a flame, a balloon, whipped cream. */
export const turnedSmooth = (profile: readonly (readonly [number, number])[]): THREE.LatheGeometry => {
  const curve = new THREE.SplineCurve(profile.map(([radius, height]) => new THREE.Vector2(radius, height)))
  const points = curve.getPoints(28)
  for (const point of points) point.x = Math.max(0, point.x)
  return new THREE.LatheGeometry(points, 36)
}

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

/** Anime prop pop: grows out of the hand on `from`, shrinks away before `to`. */
export function presence(progress: number, from: number, to: number, pace = 1): number {
  if (progress <= from || progress >= to) return 0
  const grow = Math.min(1, ((progress - from) * pace) / 0.08)
  const shrink = Math.min(1, ((to - progress) * pace) / 0.06)
  return Math.max(0, Math.min(easeOutBack(grow), shrink))
}

/** 0 → 1 between two moments of the emote. */
export const stretch = (progress: number, from: number, to: number): number =>
  THREE.MathUtils.smoothstep(progress, from, to)

/** Five-pointed star, tip up. */
export function starShape(outer: number, inner: number): THREE.Shape {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2
    const radius = i % 2 ? inner : outer
    if (i === 0) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  shape.closePath()
  return shape
}

/** Tip down, `size` from the middle to the tip. */
export function heartShape(size: number): THREE.Shape {
  const s = size
  const shape = new THREE.Shape()
  shape.moveTo(0, -s)
  shape.bezierCurveTo(-s * 1.5, 0, -s * 0.9, s * 1.1, 0, s * 0.35)
  shape.bezierCurveTo(s * 0.9, s * 1.1, s * 1.5, 0, 0, -s)
  return shape
}
