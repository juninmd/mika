/** Heeled pumps with a tapered toe. */
import { HEEL } from './haru-proportions.mjs'
import { smooth } from './haru-warp.mjs'

const [BACK, TOE] = [-0.086, 0.138]

/** Half-width and height of the shoe at `t`, 0 at the heel and 1 at the toe. */
function lastAt(t) {
  const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.66) / 0.34) ** 2)) * Math.sqrt(Math.min(1, t / 0.13))
  const ball = Math.exp(-(((t - 0.68) / 0.24) ** 2))
  return {
    half: (0.028 + 0.0085 * ball) * round,
    height: (0.062 - 0.012 * smooth(t, 0.1, 0.6)) * (0.45 + 0.55 * round),
  }
}

function upper(T, x) {
  const geometry = new T.PlaneGeometry(1, 1, 64, 72)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i)
    const arc = (p.getX(i) + 0.5) * Math.PI
    const { half, height } = lastAt(t)
    const crown = Math.sin(arc) ** 0.55
    // The opening sinks inside the foot, so instep and rim meet without a hole to hide.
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
    // The heel hangs below the bind ground: `heelLift` raises the foot and leaves it standing on y=0.
    const heel = new T.CylinderGeometry(0.0215, 0.0125, HEEL + 0.01, 32, 4)
    add('Haru_ShoeSole', heel.translate(x, (0.01 - HEEL) / 2, -0.062), m.sole, `${name}Foot`)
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
