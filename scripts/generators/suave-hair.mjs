/** Cabelo da Mika Suave: chanel de pontas viradas para fora, com a mecha central entre os olhos. */
import { gauss, smooth } from './haru-warp.mjs'

/** Onde o corte começa (acima disso o topo da cabeça fica intacto) e onde a mecha VRoid terminava. */
const CUT = { crown: 1.475, longest: 1.032, centerZ: -0.034 }
/** Altura das pontas: laterais param no ombro, nuca cobre o pescoço, frente emoldura o queixo. */
const ENDS = { side: 1.33, back: 1.305, front: 1.318 }
/** Por fora da orelha; menos que isso ela fura o cabelo. */
const EAR_CLEARANCE = 0.119

/** Direção e raio da mecha na altura do corte: o que fica de pé depois que o comprimento cai. */
export function polar([x, , z]) {
  return { angle: Math.atan2(x, z - CUT.centerZ), radius: Math.hypot(x, z - CUT.centerZ) }
}

/**
 * Chanel em espaço de bind para um ponto do EIXO da mecha (ou osso): desce reto a partir da raiz,
 * com volume na altura da bochecha e a ponta virada para fora.
 */
export function bobAxis(point, root, { length = 0, flick = 1 } = {}) {
  const [x, y, z] = point
  if (y >= CUT.crown) return point
  const depth = Math.min(1, (CUT.crown - y) / (CUT.crown - CUT.longest))
  const around = Math.abs(root.angle)
  const front = 1 - smooth(around, 0.85, 1.25)
  const back = smooth(around, 1.9, 2.7)
  const end = ENDS.front * front + (ENDS.back * back + ENDS.side * (1 - back)) * (1 - front) + length
  const ear = gauss(around, 1.5, 0.45) * smooth(depth, 0, 0.25)
  const radius = root.radius + (Math.max(root.radius, EAR_CLEARANCE) - root.radius) * ear
  const shape = 1 + 0.07 * gauss(depth, 0.4, 0.25) + 0.32 * flick * smooth(depth, 0.68, 1) ** 1.5
  const settle = smooth(depth, 0, 0.2)
  const target = [Math.sin(root.angle) * radius * shape, CUT.centerZ + Math.cos(root.angle) * radius * shape]
  return [x + (target[0] - x) * settle, CUT.crown - depth * (CUT.crown - end), z + (target[1] - z) * settle]
}

/** Componentes conexos da malha: cada um é uma mecha VRoid. */
export function strandsOf(positions, indices) {
  const parent = Array.from({ length: positions.length / 3 }, (_, i) => i)
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const seen = new Map()
  for (let i = 0; i < parent.length; i++) {
    const key = [0, 1, 2].map((axis) => positions[i * 3 + axis].toFixed(5)).join()
    if (seen.has(key)) parent[find(i)] = find(seen.get(key))
    else seen.set(key, i)
  }
  for (let i = 0; i < indices.length; i += 3) {
    parent[find(indices[i])] = find(indices[i + 1])
    parent[find(indices[i + 1])] = find(indices[i + 2])
  }
  const strands = new Map()
  for (let i = 0; i < parent.length; i++) {
    const root = find(i)
    if (!strands.has(root)) strands.set(root, [])
    strands.get(root).push(i)
  }
  return [...strands.values()]
}

/** Superfície do cabelo na frente da cabeça (superelipsoide ajustado à franja original). */
function scalpZ(x, y) {
  const up = Math.max(0, (y - 1.5) / 0.115)
  const ring = Math.max(0, 1 - Math.min(1, up) ** 2.4) ** (1 / 2.4)
  const across = Math.min(1, Math.abs(x) / 0.114 / Math.max(ring, 0.25))
  return CUT.centerZ + 0.122 * ring * (1 - across ** 2.4) ** (1 / 2.4)
}

/** Franja: raiz, meio e ponta em (x, y), largura, folga sobre a testa e corrente de osso que a balança. */
const BANGS = [
  {
    path: [
      [-0.03, 1.598],
      [-0.082, 1.54],
      [-0.104, 1.405],
    ],
    width: 0.036,
    lift: 0.004,
    chain: '01',
  },
  {
    path: [
      [-0.02, 1.603],
      [-0.066, 1.54],
      [-0.088, 1.436],
    ],
    width: 0.036,
    lift: 0.007,
    chain: '01',
  },
  {
    path: [
      [-0.012, 1.606],
      [-0.044, 1.545],
      [-0.064, 1.456],
    ],
    width: 0.034,
    lift: 0.004,
    chain: '01',
  },
  {
    path: [
      [-0.006, 1.608],
      [-0.022, 1.548],
      [-0.036, 1.47],
    ],
    width: 0.03,
    lift: 0.008,
    chain: '02',
  },
  {
    path: [
      [0.03, 1.598],
      [0.082, 1.54],
      [0.104, 1.4],
    ],
    width: 0.036,
    lift: 0.004,
    chain: '04',
  },
  {
    path: [
      [0.022, 1.603],
      [0.068, 1.54],
      [0.09, 1.43],
    ],
    width: 0.036,
    lift: 0.007,
    chain: '04',
  },
  {
    path: [
      [0.014, 1.606],
      [0.048, 1.545],
      [0.068, 1.452],
    ],
    width: 0.034,
    lift: 0.004,
    chain: '04',
  },
  {
    path: [
      [0.008, 1.608],
      [0.028, 1.548],
      [0.042, 1.474],
    ],
    width: 0.028,
    lift: 0.008,
    chain: '03',
  },
  // Mechas largas que emolduram o rosto e passam do queixo, na frente da orelha.
  {
    path: [
      [-0.034, 1.596],
      [-0.093, 1.51],
      [-0.092, 1.335],
    ],
    width: 0.05,
    lift: 0.006,
    chain: '11',
  },
  {
    path: [
      [0.034, 1.596],
      [0.093, 1.51],
      [0.092, 1.33],
    ],
    width: 0.05,
    lift: 0.006,
    chain: '12',
  },
  // Tampa a têmpora entre a franja e a lateral.
  {
    path: [
      [-0.034, 1.597],
      [-0.099, 1.525],
      [-0.104, 1.35],
    ],
    width: 0.062,
    lift: 0.014,
    chain: '11',
  },
  {
    path: [
      [0.034, 1.597],
      [0.099, 1.525],
      [0.104, 1.345],
    ],
    width: 0.062,
    lift: 0.014,
    chain: '12',
  },
  // A assinatura do corte: uma mecha solta que desce entre os olhos.
  {
    path: [
      [0.001, 1.609],
      [0.007, 1.54],
      [-0.005, 1.413],
    ],
    width: 0.027,
    lift: 0.009,
    chain: '02',
  },
]
const RINGS = 14
const AROUND = 8

function bangCenter({ path: [a, b, c], lift }, t) {
  const at = (k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * (2 * b[k] - (a[k] + c[k]) / 2) + t * t * c[k]
  const [x, y] = [at(0), at(1)]
  return [x, y, scalpZ(x, y) + lift * smooth(t, 0, 0.3)]
}

/** Mecha em gota: seção de lente, larga no meio e afiada na ponta. */
function bangGeometry(T, bang, index) {
  const out = { positions: [], normals: [], uvs: [], along: [], indices: [] }
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS
    const center = new T.Vector3(...bangCenter(bang, t))
    const tangent = new T.Vector3(...bangCenter(bang, Math.min(1, t + 0.02)))
      .sub(new T.Vector3(...bangCenter(bang, Math.max(0, t - 0.02))))
      .normalize()
    const outward = new T.Vector3(center.x, Math.max(0, center.y - 1.5) * 1.2, center.z - CUT.centerZ).normalize()
    const side = tangent.clone().cross(outward).normalize()
    outward.crossVectors(side, tangent).normalize()
    const taper = (0.55 + 0.45 * smooth(t, 0, 0.35)) * (1 - smooth(t, 0.45, 1.02)) + 0.002
    const half = bang.width * 0.5 * taper
    const thick = 0.0062 * Math.sqrt(taper)
    for (let j = 0; j <= AROUND; j++) {
      const phi = (j / AROUND) * Math.PI * 2
      const [cos, sin] = [Math.cos(phi), Math.sin(phi)]
      out.positions.push(
        ...center
          .clone()
          .addScaledVector(side, cos * half)
          .addScaledVector(outward, sin * thick)
          .toArray(),
      )
      const normal = side
        .clone()
        .multiplyScalar(cos * 0.45)
        .addScaledVector(outward, sin)
        .normalize()
      // Na ponta a normal segue a mecha: o contorno fecha em bico em vez de cortar reto.
      out.normals.push(
        ...normal
          .lerp(tangent, smooth(t, 0.9, 1))
          .normalize()
          .toArray(),
      )
      out.uvs.push(0.08 + index * 0.065 + cos * 0.03, 0.06 + t * 0.94)
      out.along.push(t)
      if (i < RINGS && j < AROUND) {
        const k = i * (AROUND + 1) + j
        out.indices.push(k, k + AROUND + 1, k + 1, k + 1, k + AROUND + 1, k + AROUND + 2)
      }
    }
  }
  return out
}

/** Troca a franja lateral original pela franja repartida; devolve os atributos completos da malha. */
export function restyleHair(T, mesh, jointIndex) {
  const { positions, normals, uvs, joints, weights, indices } = mesh
  const strands = strandsOf(positions, indices)
  const lowest = (strand) => Math.min(...strand.map((i) => positions[i * 3 + 1]))
  const fringe = new Set(strands.filter((strand) => lowest(strand) > 1.3).flat())
  if (!fringe.size) throw new Error('Franja original não encontrada na malha do cabelo')
  strands.forEach((strand, order) => {
    if (!fringe.has(strand[0])) cutStrand(mesh, strand, order)
  })
  const keep = []
  const remap = new Map()
  for (let i = 0; i < positions.length / 3; i++) {
    if (fringe.has(i)) continue
    remap.set(i, keep.length)
    keep.push(i)
  }
  const pick = (values, size) => keep.flatMap((i) => Array.from(values.subarray(i * size, i * size + size)))
  const out = {
    positions: pick(positions, 3),
    normals: pick(normals, 3),
    uvs: pick(uvs, 2),
    joints: pick(joints, 4),
    weights: pick(weights, 4),
    indices: Array.from(indices)
      .filter((i) => !fringe.has(i))
      .map((i) => remap.get(i)),
  }
  BANGS.forEach((bang, index) => {
    appendBang(out, bangGeometry(T, bang, index), bang, jointIndex)
  })
  return out
}

function appendBang(out, geometry, bang, jointIndex) {
  const base = out.positions.length / 3
  out.positions.push(...geometry.positions)
  out.normals.push(...geometry.normals)
  out.uvs.push(...geometry.uvs)
  out.indices.push(...geometry.indices.map((i) => i + base))
  const bones = ['J_Bip_C_Head', `J_Sec_Hair1_${bang.chain}`, `J_Sec_Hair2_${bang.chain}`].map(jointIndex)
  for (const t of geometry.along) {
    const loose = smooth(t, 0.4, 0.8)
    const tip = smooth(t, 0.7, 1) * loose
    out.joints.push(...bones, 0)
    out.weights.push(1 - loose, loose - tip, tip, 0)
  }
}

/**
 * Encurta uma mecha: o eixo segue o chanel e a seção acompanha rígida, afiando na ponta.
 * Comprimento e abertura variam por mecha para o corte não terminar em linha reta.
 */
function cutStrand({ positions, normals, uvs }, strand, order) {
  const vary = Math.sin(order * 12.9898) * 43758.5453
  const noise = vary - Math.floor(vary)
  const cut = { length: (noise - 0.5) * 0.026, flick: 0.7 + noise * 0.6 }
  const axis = strandAxis(positions, uvs, strand)
  const root = polar(axis.atHeight(CUT.crown - 0.02))
  // As mechas da frente nasciam empilhadas no mesmo ângulo: abrem em leque sobre a orelha.
  if (Math.abs(root.angle) < 1.25) root.angle += Math.sign(root.angle) * (order % 3) * 0.2
  for (const i of strand) {
    const v = uvs[i * 2 + 1]
    const center = axis.at(v)
    if (center[1] >= CUT.crown) continue
    const settle = smooth(CUT.crown - center[1], 0, 0.06)
    const turn = (root.angle - polar(center).angle) * settle
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const rotate = ([x, y, z]) => [x * cos + z * sin, y, z * cos - x * sin]
    const sharp = 1 - 0.6 * smooth(v, 0.75, 1)
    const offset = rotate([0, 1, 2].map((k) => positions[i * 3 + k] - center[k]))
    const moved = bobAxis(center, root, cut)
    const squash = 1 - 0.6 * settle
    positions.set([moved[0] + offset[0] * sharp, moved[1] + offset[1] * squash, moved[2] + offset[2] * sharp], i * 3)
    normals.set(rotate(Array.from(normals.subarray(i * 3, i * 3 + 3))), i * 3)
  }
}

function strandAxis(positions, uvs, strand) {
  const BINS = 24
  const sums = Array.from({ length: BINS + 1 }, () => [0, 0, 0, 0])
  for (const i of strand) {
    const bin = sums[Math.round(Math.min(1, Math.max(0, uvs[i * 2 + 1])) * BINS)]
    for (let k = 0; k < 3; k++) bin[k] += positions[i * 3 + k]
    bin[3]++
  }
  const known = sums.map((s, i) => (s[3] ? [i / BINS, s.slice(0, 3).map((v) => v / s[3])] : null)).filter(Boolean)
  const at = (v) => {
    const next = known.findIndex(([bin]) => bin >= v)
    if (next <= 0) return next === 0 ? known[0][1] : known.at(-1)[1]
    const [[a, from], [b, to]] = [known[next - 1], known[next]]
    return from.map((value, k) => value + (to[k] - value) * ((v - a) / (b - a)))
  }
  return { at, atHeight: (y) => (known.find(([, center]) => center[1] <= y) ?? known.at(-1))[1] }
}
