/**
 * Repairs the clothes and accessories of Mika Aurora straight in the glTF.
 *
 *   git show f084079:apps/desktop/src/renderer/public/vrm/mika/mika.vrm > /tmp/mika-before.vrm
 *   node scripts/avatar/repair-mika.mjs /tmp/mika-before.vrm apps/desktop/src/renderer/public/vrm/mika/mika.vrm
 *
 * The input is the file BEFORE the repair: every fix moves vertices, so running it twice doubles them.
 * Skeleton, expressions, materials and textures are untouched; regenerate Mika Suave afterwards.
 */
import { smooth, warpInPlace } from '../generators/haru-warp.mjs'
import { centroid, outermostHit, outlineAround, seatOnSurface, skinToStrand } from '../generators/vrm-fit.mjs'
import { closeContour, point, sewEdges } from './mesh-seams.mjs'
import { editVrm } from './vrm-edit.mjs'

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('usage: repair-mika.mjs <before.vrm> <out.vrm>')
const { gltf, open, save } = editVrm(input)
if (gltf.asset.extras?.repaired) throw new Error(`${input} was already repaired: start from the original file`)

const joint = (name) => gltf.skins[0].joints.findIndex((node) => gltf.nodes[node].name === name)

function setWeights(piece, i, influences) {
  const top = influences
    .filter(([, weight]) => weight > 1e-4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const total = top.reduce((sum, [, weight]) => sum + weight, 0)
  for (let k = 0; k < 4; k++) {
    piece.joints[i * 4 + k] = top[k]?.[0] ?? 0
    piece.weights[i * 4 + k] = (top[k]?.[1] ?? 0) / total
  }
}

// --- Skirt: it hung 100% from the hips, so every raised thigh went straight through it. ---

const HIPS = joint('J_Bip_C_Hips')

/** Over the hip joint the cloth stays on the waist; below it rides the thigh, and the hem swings on its springs. */
function skirtWeights([x, y, z]) {
  // Each hip stands at its own height: a narrow blend showed that centimetre as a step in the hem.
  const left = smooth(x, -0.12, 0.12)
  const angle = Math.atan2(z, Math.abs(x))
  const front = smooth(angle, 0.35, 0.95)
  const hem = 1 - smooth(y, 0.75, 0.84)
  const thigh = (1 - 0.18 * front) * (1 - smooth(y, 0.8 - 0.04 * front, 0.955))
  // Turning with the thigh alone, the front folds up behind the waistband when she sits; the shin pulls it onto the lap.
  const shin = 0.15 * front * hem
  const sway = 0.5 * hem * (1 - front)
  const back = 1 - smooth(angle, -0.95, -0.35)
  // A vertex holds 4 bones: with both legs' helpers alive at the centre, the fifth was cut off and the hem stepped there.
  const sides = [
    ['L', left, Math.max(0, 2 * left - 1)],
    ['R', 1 - left, Math.max(0, 1 - 2 * left)],
  ]
  return [
    [HIPS, 1 - thigh],
    ...sides.flatMap(([side, share, lead]) => [
      [joint(`J_Bip_${side}_UpperLeg`), thigh * (share - lead * (sway + shin))],
      [joint(`J_Bip_${side}_LowerLeg`), thigh * lead * shin],
      [joint(`J_Sec_${side}_TopsUpperLegBack`), thigh * lead * sway * back],
      [joint(`J_Sec_${side}_TopsUpperLegSide`), thigh * lead * sway * (1 - back)],
    ]),
  ]
}

const WAIST = { x: 0, z: 0.02 }

function repairSkirt() {
  const [shirt] = open('Renewal_FittedShirt')
  const outline = outlineAround(shirt.positions, WAIST, [1, 1.07])
  // The waistband cut through the shirt hem; now the shirt is tucked in, all the way around.
  const fitWaist = ([x, y, z]) => {
    const radius = Math.hypot(x - WAIST.x, z - WAIST.z)
    const missing = (outline(x, z) + 0.004 - radius) * smooth(y, 0.9, 1.02)
    const grow = 1 + missing / radius
    return [WAIST.x + (x - WAIST.x) * grow, y, WAIST.z + (z - WAIST.z) * grow]
  }
  for (const piece of open('Renewal_PleatedSkirt')) {
    warpInPlace(fitWaist, piece.positions, piece.normals, ([, y]) => y > 0.9)
    for (let i = 0; i < piece.positions.length / 3; i++) setWeights(piece, i, skirtWeights(point(piece.positions, i)))
    piece.save('positions', 'normals', 'joints', 'weights')
  }
  // What is under the waistband bends with it, or leaning forward would push the shirt back out.
  for (let i = 0; i < shirt.positions.length / 3; i++) {
    const hold = 1 - smooth(shirt.positions[i * 3 + 1], 1.045, 1.1)
    if (hold === 0) continue
    const own = [0, 1, 2, 3].map((k) => [shirt.joints[i * 4 + k], shirt.weights[i * 4 + k] * (1 - hold)])
    const hips = own.filter(([bone]) => bone === HIPS).reduce((sum, [, weight]) => sum + weight, hold)
    setWeights(shirt, i, [[HIPS, hips], ...own.filter(([bone]) => bone !== HIPS)])
  }
  shirt.save('joints', 'weights')
}

// --- Feet: bare skin and torn sock edges showed through the shoe opening. ---

const ANKLE = { x: 0.077, z: -0.032 }

/** Slims the ankle into the shoe collar, which was cut for the bare VRoid foot. */
const slimAnkle = (side, amount) => (p) => {
  const [x, y, z] = p
  const axis = side * ANKLE.x
  const radius = Math.hypot(x - axis, z - ANKLE.z)
  const shrink = 1 - (amount * (1 - smooth(y, 0.1, 0.19))) / Math.max(radius, 0.02)
  return [axis + (x - axis) * shrink, y, ANKLE.z + (z - ANKLE.z) * shrink]
}

/** The sock was two tubes overlapping at the ankle, a torn ring around the leg: both now follow one outline. */
function joinAnkle({ positions, normals }, axis) {
  const [foot, shin] = [outlineAround(positions, axis, [0.08, 0.1]), outlineAround(positions, axis, [0.16, 0.18])]
  const joined = ([x, y, z]) => {
    const radius = Math.hypot(x - axis.x, z - axis.z)
    const t = smooth(y, 0.09, 0.17)
    const target = foot(x, z) * (1 - t) + shin(x, z) * t
    const scale = 1 + ((target - radius) / radius) * smooth(y, 0.08, 0.095) * (1 - smooth(y, 0.165, 0.185))
    // The ragged lower edge tucks into the shoe.
    const tucked = y - 0.8 * Math.max(0, 0.1 - y)
    return [axis.x + (x - axis.x) * scale, tucked, axis.z + (z - axis.z) * scale]
  }
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1]
    if (y > 0.185) continue
    if (y > 0.09) normals.set(outward(positions[i] - axis.x, positions[i + 2] - axis.z), i)
    positions.set(joined([positions[i], y, positions[i + 2]]), i)
  }
}

const outward = (x, z) => [x / Math.hypot(x, z), 0, z / Math.hypot(x, z)]

function removeFaces(piece, covered, test = 'every') {
  const kept = []
  const taken = []
  for (let i = 0; i < piece.indices.length; i += 3) {
    const face = [...piece.indices.slice(i, i + 3)]
    ;(face[test]((v) => covered(point(piece.positions, v), v)) ? taken : kept).push(...face)
  }
  piece.indices = kept
  return taken
}

/** Below the collar the sock never leaves the shoe opening, or it saws through the leather. */
function insideShoe(shoe, axis, side) {
  const own = shoe.positions.filter((_, i) => shoe.positions[i - (i % 3)] * side > 0)
  const opening = outlineAround(own, axis, [0.072, 0.11])
  return ([x, y, z]) => {
    const radius = Math.hypot(x - axis.x, z - axis.z)
    const excess = Math.max(0, radius - opening(x, z) + 0.006) * (1 - smooth(y, 0.1, 0.135))
    const scale = 1 - excess / Math.max(radius, 1e-3)
    return [axis.x + (x - axis.x) * scale, y, axis.z + (z - axis.z) * scale]
  }
}

/** The foot inside the shoe becomes part of the sock. */
function wearFoot(sock, body, faces, side) {
  const used = [...new Set(faces)]
  const offset = sock.positions.length / 3
  const slot = new Map(used.map((v, i) => [v, offset + i]))
  const grown = (key, size, values) => [...sock[key], ...values.flat()].slice(0, (offset + used.length) * size)
  const pick = (key, size) => used.map((v) => [...body[key].subarray(v * size, v * size + size)])
  const positions = Float32Array.from(pick('positions', 3).flat())
  const normals = Float32Array.from(pick('normals', 3).flat())
  warpInPlace(slimAnkle(side, 0.009), positions, normals, ([, y]) => y > 0.05)
  sock.uvs = grown(
    'uvs',
    2,
    used.map(() => [...sock.uvs.subarray(0, 2)]),
  )
  sock.joints = grown('joints', 4, pick('joints', 4))
  sock.weights = grown('weights', 4, pick('weights', 4))
  sock.indices = [...sock.indices, ...faces.map((v) => slot.get(v))]
  sock.positions = [...sock.positions, ...positions]
  sock.normals = [...sock.normals, ...normals]
}

function repairFeet() {
  const [body, shoe] = open('Body')
  for (const side of [1, -1]) {
    const [sock] = open(`Renewal_${side}_KnitSock`)
    // Above the shoe the sock alone covers the ankle: a second layer there drew a torn line across it.
    removeFaces(body, ([x, y]) => y > 0.09 && y < 0.2 && x * side > 0, 'some')
    const faces = removeFaces(body, ([x, y]) => y < 0.2 && x * side > 0)
    // The sole of the foot is never seen, only pokes through the leather.
    const seen = faces.filter((_, k) => [0, 1, 2].some((j) => body.positions[faces[k - (k % 3) + j] * 3 + 1] > 0.05))
    const axis = { x: side * ANKLE.x, z: ANKLE.z }
    // The knit has an inner wall; pressed against the outer one it flickers through it.
    removeFaces(
      sock,
      ([x, y, z], v) => {
        const out = outward(x - axis.x, z - axis.z)
        return y < 0.2 && out[0] * sock.normals[v * 3] + out[2] * sock.normals[v * 3 + 2] < 0.3
      },
      'some',
    )
    sewEdges(sock, 0.2, 0.006)
    joinAnkle(sock, axis)
    warpInPlace(slimAnkle(side, 0.006), sock.positions, sock.normals, ([, y]) => y < 0.19)
    warpInPlace(insideShoe(shoe, axis, side), sock.positions, sock.normals, ([, y]) => y > 0.06 && y < 0.135)
    wearFoot(sock, body, seen, side)
    sock.save('positions', 'normals', 'uvs', 'joints', 'weights', 'indices')
  }
  // Knee skin a hair wider than the sock broke through its elastic.
  const slimKnee = (p) => {
    const [x, y, z] = p
    const [side, top] = x > 0 ? [1, 0.473] : [-1, 0.523]
    const shrink = 1 - (0.004 * (1 - smooth(y, top, top + 0.02))) / Math.max(0.02, Math.hypot(x - side * ANKLE.x, z))
    return [side * ANKLE.x + (x - side * ANKLE.x) * shrink, y, z * shrink]
  }
  warpInPlace(slimKnee, body.positions, body.normals, ([, y]) => y > 0.3 && y < 0.56)
  body.save('positions', 'normals')
  // The belly skin is a millimetre under the shirt and came through it when she leaned.
  removeFaces(body, ([x, y]) => y > 1 && y < 1.115 && Math.abs(x) < 0.2)
  body.save('indices')
}

/** The light strip was a straight bar next to a curved shoe: wrap it on the leather, vertex by vertex. */
function repairSneakerLights() {
  const shoe = open('Body')[1]
  for (const [name, side] of [
    ['Aurora_SneakerSignal', -1],
    ['Aurora_SneakerSignal.001', 1],
  ]) {
    const [strip] = open(name)
    const sole = open(name.replace('SneakerSignal', 'PlatformSole'))
    const surfaces = [shoe, ...sole]
    const middle =
      (Math.min(...strip.positions.filter((_, i) => i % 3 === 0)) +
        Math.max(...strip.positions.filter((_, i) => i % 3 === 0))) /
      2
    for (let i = 0; i < strip.positions.length / 3; i++) {
      const [x, y, z] = point(strip.positions, i)
      const hit = outermostHit(surfaces, [side * ANKLE.x, y, z], [side, 0, 0])
      if (hit)
        strip.positions[i * 3] = hit.point[0] + 0.0025 + Math.max(-0.002, Math.min(0.001, (x - middle) * side)) * side
    }
    strip.save('positions')
    sole.forEach(closeContour)
  }
}

// --- Hair accessories: the barrette floated 2.7 cm off the hair. ---

function repairAccessories() {
  const hair = open('Hair')
  const [pearl] = open('Aurora_BarrettePearl')
  const [signal] = open('Aurora_BarretteSignal')
  const origin = [0, 1.47, -0.03]
  seatOnSurface([pearl, signal], hair, { origin, lift: -0.002 })
  for (const piece of [pearl, signal]) {
    skinToStrand(piece, hair, origin)
    piece.save('positions', 'normals', 'joints', 'weights')
  }
  // The stars hung inside the side strands, with only their tips sticking out: back to the ear lobe.
  const skin = [open('Body')[0], open('Face')[2]]
  for (const [name, side] of [
    ['Aurora_StarEarring', -1],
    ['Aurora_StarEarring.001', 1],
  ]) {
    const [star] = open(name)
    const [x, y, z] = centroid(star.positions)
    const lobe = outermostHit(skin, [0, y + 0.008, z], [side, 0, 0])
    if (!lobe) throw new Error(`${name}: no ear at this height`)
    for (let i = 0; i < star.positions.length; i += 3) star.positions[i] += lobe.point[0] + side * 0.003 - x
    star.save('positions')
  }
}

repairSkirt()
repairFeet()
repairSneakerLights()
closeContour(open('Body')[1])
repairAccessories()

gltf.asset.extras = { ...gltf.asset.extras, repaired: true }
save(output)
