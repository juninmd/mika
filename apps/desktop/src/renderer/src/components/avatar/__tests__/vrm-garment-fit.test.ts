import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it, vi } from 'vitest'
import { loadVrmGltf } from '../vrm-scene-setup'

/**
 * Clothes have to stay on the body in every pose, not only in the rest pose the models were drawn in.
 * The files are read straight from the GLB: the defects were in the geometry and bone weights they ship.
 */
const FOLDER = 'apps/desktop/src/renderer/public/vrm/mika'
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }
const READERS: Record<number, { bytes: number; read: (view: DataView, at: number) => number }> = {
  5121: { bytes: 1, read: (view, at) => view.getUint8(at) },
  5123: { bytes: 2, read: (view, at) => view.getUint16(at, true) },
  5125: { bytes: 4, read: (view, at) => view.getUint32(at, true) },
  5126: { bytes: 4, read: (view, at) => view.getFloat32(at, true) },
}

interface Piece {
  material: string
  positions: number[]
  indices: number[]
  joints: number[]
  weights: number[]
}

function openModel(name: string) {
  const file = readFileSync(resolve(FOLDER, name))
  const jsonEnd = 20 + file.readUInt32LE(12)
  const gltf = JSON.parse(file.subarray(20, jsonEnd).toString())
  const view = new DataView(file.buffer, file.byteOffset + jsonEnd + 8)
  const values = (index: number): number[] => {
    const accessor = gltf.accessors[index]
    const { byteOffset = 0, byteStride } = gltf.bufferViews[accessor.bufferView]
    const { bytes, read } = READERS[accessor.componentType]
    const width = COMPONENTS[accessor.type]
    const start = byteOffset + (accessor.byteOffset ?? 0)
    return Array.from({ length: accessor.count * width }, (_, i) =>
      read(view, start + Math.floor(i / width) * (byteStride ?? width * bytes) + (i % width) * bytes),
    )
  }
  const pieces = (node: RegExp): Piece[] =>
    gltf.nodes
      .filter((entry: { name: string; mesh?: number }) => entry.mesh !== undefined && node.test(entry.name))
      .flatMap((entry: { mesh: number }) => gltf.meshes[entry.mesh].primitives)
      .map((primitive: { material: number; indices: number; attributes: Record<string, number> }) => ({
        material: gltf.materials[primitive.material].name,
        positions: values(primitive.attributes.POSITION),
        indices: values(primitive.indices),
        joints: values(primitive.attributes.JOINTS_0),
        weights: values(primitive.attributes.WEIGHTS_0),
      }))
  const skin = gltf.skins[0]
  const binds = values(skin.inverseBindMatrices)
  const slot = (bone: string) => skin.joints.findIndex((node: number) => gltf.nodes[node].name === bone)
  const origin = (bone: string) => {
    const at = slot(bone) * 16
    return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(binds.slice(at, at + 16)).invert())
  }
  const below = (bone: string): Set<number> => {
    const walk = (node: number): number[] => [node, ...(gltf.nodes[node].children ?? []).flatMap(walk)]
    return new Set(walk(skin.joints[slot(bone)]).map((node) => skin.joints.indexOf(node)))
  }
  return { pieces, origin, below }
}
type Model = ReturnType<typeof openModel>

/** Linear skinning of the thighs swung forward by `angle`, everything below them following rigidly. */
function legsRaised(model: Model, angle: number, thighs = ['J_Bip_L_UpperLeg', 'J_Bip_R_UpperLeg']) {
  const legs = thighs.map((bone) => ({
    pivot: model.origin(bone),
    bones: model.below(bone),
  }))
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -angle)
  return ({ positions, joints, weights }: Piece): THREE.Vector3[] =>
    Array.from({ length: positions.length / 3 }, (_, i) => {
      const rest = new THREE.Vector3().fromArray(positions, i * 3)
      const posed = rest.clone()
      for (const { pivot, bones } of legs) {
        const share = [0, 1, 2, 3].reduce((sum, k) => sum + (bones.has(joints[i * 4 + k]) ? weights[i * 4 + k] : 0), 0)
        posed.addScaledVector(rest.clone().sub(pivot).applyQuaternion(turn).add(pivot).sub(rest), share)
      }
      return posed
    })
}

function trianglesOf(points: THREE.Vector3[], indices: number[]): THREE.Triangle[] {
  return Array.from(
    { length: indices.length / 3 },
    (_, i) => new THREE.Triangle(...([0, 1, 2].map((k) => points[indices[i * 3 + k]]) as [never, never, never])),
  )
}

const restPoints = ({ positions }: Piece) =>
  Array.from({ length: positions.length / 3 }, (_, i) => new THREE.Vector3().fromArray(positions, i * 3))

/** How many cloth triangles the thigh bone goes through, hip to knee, with both legs raised by `angle`. */
function clothPiercedByThigh(file: string, skirtNode: RegExp, angle: number): number {
  const model = openModel(file)
  const pose = legsRaised(model, angle)
  const cloth = model.pieces(skirtNode).flatMap((piece) => trianglesOf(pose(piece), piece.indices))
  const hit = new THREE.Vector3()
  let pierced = 0
  for (const side of ['L', 'R']) {
    const hip = model.origin(`J_Bip_${side}_UpperLeg`)
    const length = hip.distanceTo(model.origin(`J_Bip_${side}_LowerLeg`))
    const ray = new THREE.Ray(hip, new THREE.Vector3(0, -Math.cos(angle), Math.sin(angle)))
    pierced += cloth.filter(
      ({ a, b, c }) => ray.intersectTriangle(a, b, c, false, hit) && hit.distanceTo(hip) < length,
    ).length
  }
  return pierced
}

type Edge = readonly [THREE.Vector3, THREE.Vector3]

/** Edges with cloth on one side only: where a garment ends, or where it is torn. */
function openEdges(points: THREE.Vector3[], indices: number[]): Edge[] {
  const place = (i: number) =>
    points[i]
      .toArray()
      .map((v) => Math.round(v * 2e4))
      .join()
  const edges = new Map<string, { count: number; edge: Edge }>()
  indices.forEach((from, i) => {
    const to = indices[i % 3 === 2 ? i - 2 : i + 1]
    const key = [place(from), place(to)].sort().join('|')
    edges.set(key, { count: (edges.get(key)?.count ?? 0) + 1, edge: [points[from], points[to]] })
  })
  return [...edges.values()].filter(({ count }) => count === 1).map(({ edge }) => edge)
}

/** The primitives of a garment as a single mesh: a stripe of another colour is not a tear. */
function joined(pieces: Piece[]): [THREE.Vector3[], number[]] {
  const first = pieces.map((_, k) => pieces.slice(0, k).reduce((sum, piece) => sum + piece.positions.length / 3, 0))
  return [pieces.flatMap(restPoints), pieces.flatMap((piece, k) => piece.indices.map((i) => i + first[k]))]
}

/** Directions, in half degrees around the spine, where a level look outwards meets no cloth. */
function slitsAround(pieces: Piece[], heights: number[], [from, to]: [number, number]): string[] {
  const cloth = pieces.flatMap((piece) => trianglesOf(restPoints(piece), piece.indices))
  const hit = new THREE.Vector3()
  return heights.flatMap((y) => {
    const level = cloth.filter(({ a, b, c }) => Math.min(a.y, b.y, c.y) <= y && Math.max(a.y, b.y, c.y) >= y)
    return Array.from({ length: (to - from) * 2 }, (_, i) => from + i / 2).flatMap((degrees) => {
      const angle = THREE.MathUtils.degToRad(degrees)
      const look = new THREE.Ray(new THREE.Vector3(0, y, 0), new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)))
      return level.some(({ a, b, c }) => look.intersectTriangle(a, b, c, false, hit)) ? [] : [`${y} m, ${degrees}°`]
    })
  })
}

function gapBetween(pieces: Piece[], surface: Piece[]): number {
  const triangles = surface.flatMap((piece) => trianglesOf(restPoints(piece), piece.indices))
  const nearest = new THREE.Vector3()
  let gap = Infinity
  for (const point of pieces.flatMap(restPoints)) {
    for (const triangle of triangles) {
      if (triangle.a.distanceToSquared(point) > 0.01) continue
      gap = Math.min(gap, triangle.closestPointToPoint(point, nearest).distanceTo(point))
    }
  }
  return gap
}

describe('clothes follow the body', () => {
  it.each([
    ['Mika Aurora', 'mika.vrm', /^Renewal_PleatedSkirt$/],
    ['Mika Suave', 'mika-suave.vrm', /^Renewal_PleatedSkirt$/],
    ['Suave Haikara', 'mika-suave.vrm', /^Outfit_Haikara_Hakama$/],
  ])('%s: the skirt goes along with raised legs, dancing or sitting', (_, file, skirt) => {
    for (const angle of [0.5, 1, 1.45]) {
      expect(clothPiercedByThigh(file, skirt, angle), `${angle} rad`).toBe(0)
    }
  })

  // Overlapping tubes and open slits drew dark lines around the ankle and down the shin, and the hem was torn.
  it.each(['mika.vrm', 'mika-suave.vrm'])('%s: the sock is one piece of cloth from the shoe to the hem', (file) => {
    const model = openModel(file)
    for (const side of ['1', '-1']) {
      const sock = model.pieces(new RegExp(`^Renewal_${side}_KnitSock$`))
      const edges = openEdges(...joined(sock))
      const hem = Math.max(...sock.flatMap((piece) => piece.indices.map((i) => piece.positions[i * 3 + 1])))
      expect(edges.filter((edge) => edge.every(({ y }) => y > 0.1 && y < hem - 0.002))).toEqual([])
    }
  })

  // Cut and never sewn, the shirt and the jacket had slits that the ink contour filled with black lines.
  it.each(['mika.vrm', 'mika-suave.vrm'])('%s: the shirt and the back of the jacket have no slits', (file) => {
    const model = openModel(file)
    const shirt = model.pieces(/^Renewal_FittedShirt$/)
    expect(slitsAround(shirt, [1.06, 1.11], [0, 360])).toEqual([])
    expect(slitsAround(shirt, [1.18, 1.2], [60, 120])).toEqual([])
    expect(slitsAround(model.pieces(/^Renewal_CroppedJacket$/), [1.18, 1.21, 1.25], [230, 310])).toEqual([])
  })

  // Standing on one leg, the hem dropped a centimetre from one pleat to the next at the front.
  it.each(['mika.vrm', 'mika-suave.vrm'])('%s: the hem slopes between the legs, with no step', (file) => {
    const model = openModel(file)
    const pose = legsRaised(model, 0.3, ['J_Bip_L_UpperLeg'])
    const steepest = model.pieces(/^Renewal_PleatedSkirt$/).flatMap((piece) => {
      const [rest, posed] = [restPoints(piece), pose(piece)]
      return piece.indices.flatMap((from, i) => {
        const to = piece.indices[i % 3 === 2 ? i - 2 : i + 1]
        const front = [from, to].every((v) => rest[v].y < 0.76 && Math.abs(rest[v].x) < 0.07 && rest[v].z > 0.1)
        const run = Math.abs(rest[from].x - rest[to].x)
        const drop = Math.abs(posed[from].y - rest[from].y - (posed[to].y - rest[to].y))
        return front && run > 0.002 ? [drop / run] : []
      })
    })
    expect(steepest.length).toBeGreaterThan(20)
    expect(Math.max(...steepest)).toBeLessThan(0.6)
  })

  it.each(['mika.vrm', 'mika-suave.vrm'])('%s: the hair clip rests on the hair', (file) => {
    const model = openModel(file)
    expect(gapBetween(model.pieces(/^Aurora_Barrette/), model.pieces(/^Hair$/))).toBeLessThan(0.003)
  })
})

describe('loading a model', () => {
  it('keeps every mesh drawn: culling uses the first pose, so legs and shoes vanished when she sat', async () => {
    const box = new THREE.BoxGeometry()
    const scene = new THREE.Group().add(new THREE.Mesh(box), new THREE.Group().add(new THREE.Mesh(box)))
    const vrm = { scene, meta: { metaVersion: '1' } } as unknown as VRM
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene, userData: { vrm } } as unknown as GLTF)
    await loadVrmGltf('mika.vrm')
    const culled: string[] = []
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh && node.frustumCulled) culled.push(node.type)
    })
    expect(culled).toEqual([])
  })
})
