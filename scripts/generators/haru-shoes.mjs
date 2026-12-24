/** Round-toe strap shoes under slouched knit socks: the soft end of a leg that used to be a boot tube. */
import { legReach, legSlice } from './haru-legwear.mjs'
import { bow, line3 } from './haru-outfit-shapes.mjs'
import { HEEL } from './haru-proportions.mjs'
import { smooth } from './haru-warp.mjs'

const [BACK, TOE] = [-0.086, 0.138]
const SOCK = { bottom: 0.092, top: 0.4 }

/** Half-width and height of the shoe at `t`, 0 at the heel and 1 at the toe. */
function lastAt(t) {
  const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.74) / 0.26) ** 2.4)) * Math.sqrt(Math.min(1, t / 0.13))
  const ball = Math.exp(-(((t - 0.68) / 0.24) ** 2))
  return { half: (0.03 + 0.0095 * ball) * round, height: (0.062 - 0.012 * smooth(t, 0.1, 0.6)) * (0.45 + 0.55 * round) }
}

function upper(T, x) {
  const geometry = new T.PlaneGeometry(1, 1, 64, 72)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i)
    const arc = (p.getX(i) + 0.5) * Math.PI
    const { half, height } = lastAt(t)
    const crown = Math.sin(arc) ** 0.55
    // The opening sinks inside the foot, so sock and rim meet without a hole to hide.
    const open = smooth(t, 0.09, 0.16) * (1 - smooth(t, 0.55, 0.62)) * smooth(crown, 0.82, 0.97)
    p.setXYZ(
      i,
      x + Math.cos(arc) * half * (1 - open * 0.35),
      0.004 + height * crown - open * 0.03,
      BACK + (TOE - BACK) * t,
    )
  }
  geometry.computeVertexNormals()
  return geometry
}

function sole(T, x) {
  const outline = [1, -1].flatMap((side) =>
    Array.from({ length: 40 }, (_, i) => {
      const t = side > 0 ? i / 39 : 1 - i / 39
      return new T.Vector2(side * (lastAt(t).half + 0.0025), BACK + (TOE - BACK) * t)
    }),
  )
  const slab = new T.ExtrudeGeometry(new T.Shape(outline), { depth: 0.011, bevelEnabled: false })
  return slab.rotateX(Math.PI / 2).translate(x, 0.011, 0)
}

export function addShoes({ T, add, m, footX }) {
  for (const side of [1, -1]) {
    const name = side > 0 ? 'left' : 'right'
    const x = footX(side) + side * 0.003
    add('Haru_Shoe', upper(T, x), m.shoe, `${name}Foot`)
    add('Haru_ShoeSole', sole(T, x), m.sole, `${name}Foot`)
    const heel = new T.CylinderGeometry(0.03, 0.028, HEEL + 0.008, 32, 2).scale(1, 1, 1.1)
    add('Haru_ShoeSole', heel.translate(x, (0.008 - HEEL) / 2, -0.055), m.sole, `${name}Foot`)
    const strap = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 23) * Math.PI
      return [x + Math.cos(a) * 0.0375, 0.03 + Math.sin(a) ** 0.7 * 0.062, 0.022 - Math.sin(a) * 0.01]
    })
    for (const shift of [-0.004, 0, 0.004]) {
      const band = strap.map(([px, py, pz]) => [px, py - shift * 0.5, pz + shift])
      line3(T, add, 'Haru_ShoeStrap', band, 0.0034, m.shoe, `${name}Foot`, 48)
    }
    bow(T, add, 'Haru_ShoeBow', m.ribbon, `${name}Foot`, [x + side * 0.004, 0.094, 0.02], 0.026)
  }
}

/** The foot is narrower and flatter than its shoe, or toes and heel come through the leather. */
export function tuckFoot(positions, footX) {
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3)
    if (y > 0.13 || Math.abs(x) > 0.2) continue
    const inside = 1 - smooth(y, 0.06, 0.12)
    const center = footX(x)
    positions[i] = center + (x - center) * (1 - 0.24 * inside)
    positions[i + 1] = y - smooth(z, 0.04, 0.1) * 0.012 * inside + 0.004 * inside
    positions[i + 2] = z * (1 - 0.1 * inside)
  }
}

export function addSocks({ T, add, m, legs, foot }) {
  add('Haru_Sock', foot.geometry, m.sock, 'hips', foot.weights)
  for (const side of [1, -1]) {
    const name = side > 0 ? 'left' : 'right'
    const samples = [0.12, 0.16, 0.2, 0.25, 0.3, 0.35, SOCK.top].map((y) => legSlice(legs, side, y))
    const at = (angle, y) => {
      const next = Math.max(
        1,
        samples.findIndex((s) => s.center[1] >= y),
      )
      const [a, b] = [samples[next - 1], samples[next]]
      const k = Math.max(0, (y - a.center[1]) / (b.center[1] - a.center[1]))
      const lerp = (pick) => pick(a) + (pick(b) - pick(a)) * k
      const reach = lerp((s) => legReach(s, angle))
      // Knit piles up toward the ankle: slanted folds below, smooth over the calf.
      const pile = 1 - smooth(y, 0.13, 0.27)
      const ring = Math.sin(y * 150 + Math.sin(angle + side) * 2.4 + Math.sin(angle * 3) * 0.8)
      const r = reach + 0.0042 + pile * (0.0075 + ring * 0.0036)
      return [
        lerp((s) => s.center[0]) + Math.cos(angle) * r,
        y + pile * Math.cos(angle * 2) * 0.003,
        lerp((s) => s.center[2]) + Math.sin(angle) * r,
      ]
    }
    const geometry = new T.CylinderGeometry(1, 1, 1, 48, 84, true)
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = SOCK.bottom + (SOCK.top - SOCK.bottom) * (p.getY(i) + 0.5)
      p.setXYZ(i, ...at(Math.atan2(p.getZ(i), p.getX(i)), y))
    }
    geometry.computeVertexNormals()
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 2)
    add('Haru_Sock', geometry, m.sock, `${name}LowerLeg`, (q, i) => {
      const shin = smooth(q.getY(i), 0.09, 0.15)
      return [
        [`${name}LowerLeg`, shin],
        [`${name}Foot`, 1 - shin],
      ]
    })
    const cuff = Array.from({ length: 49 }, (_, i) => at((i / 48) * 2 * Math.PI, SOCK.top))
    line3(T, add, 'Haru_Sock', cuff, 0.0045, m.sock, `${name}LowerLeg`, 128)
  }
}
