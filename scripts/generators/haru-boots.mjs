/** Laced ankle boots: the base sneaker becomes the vamp, under a fitted shaft and a stacked heel. */
import { legRadius } from './haru-legwear.mjs'
import { line3 } from './haru-outfit-shapes.mjs'
import { HEEL } from './haru-proportions.mjs'

const SHAFT = { bottom: 0.066, top: 0.225 }

/** Slims the sneaker into a tapered toe with a flat, thin sole. */
export function slimShoe(T, positions, footX) {
  for (let i = 0; i < positions.length; i += 3) {
    const center = footX(positions[i])
    const toe = T.MathUtils.smoothstep(positions[i + 2], 0.05, 0.14)
    positions[i] = center + (positions[i] - center) * (0.86 - toe * 0.16)
    // The padded collar at the back would stick out behind the ankle.
    const collar =
      T.MathUtils.smoothstep(positions[i + 1], 0.04, 0.075) *
      (1 - T.MathUtils.smoothstep(positions[i + 2], -0.03, 0.02))
    positions[i + 2] += collar * 0.022
    // Laces, tongue and heel tab fold under the shaft.
    positions[i + 1] = Math.min(positions[i + 1] * (1 - toe * 0.18), 0.082)
  }
}

export function addBoots({ T, add, m, legs, footX }) {
  for (const side of [1, -1]) {
    const name = side > 0 ? 'left' : 'right'
    const weights = (p, i) => {
      const shin = T.MathUtils.smoothstep(p.getY(i), 0.085, 0.15)
      return [
        [`${name}LowerLeg`, shin],
        [`${name}Foot`, 1 - shin],
      ]
    }
    const at = shaftSurface(T, legs, side)
    add('Haru_BootShaft', shaft(T, at), m.boots, `${name}Foot`, weights)
    const cuff = Array.from({ length: 65 }, (_, i) => at((i / 64) * 2 * Math.PI, 1, 0.001))
    line3(T, add, 'Haru_BootCuff', cuff, 0.0045, m.sole, `${name}LowerLeg`, 128)
    for (let row = 0; row < 4; row++) {
      const [low, high] = [0.2 + row * 0.17, 0.2 + (row + 1) * 0.17]
      for (const turn of [-1, 1]) {
        const front = Math.PI / 2
        const lace = [
          at(front + turn * 0.42, low, 0.0015),
          at(front, (low + high) / 2, 0.003),
          at(front - turn * 0.42, high, 0.0015),
        ]
        line3(T, add, 'Haru_BootLace', lace, 0.0015, m.gold, `${name}LowerLeg`, 16, weights)
      }
    }
    // The heel hangs below the bind ground: `heelLift` raises the foot and leaves it standing on y=0.
    const heel = new T.CylinderGeometry(0.0225, 0.0165, HEEL + 0.012, 32, 4)
    heel.translate(footX(side), (0.012 - HEEL) / 2, -0.052)
    add('Haru_BootHeel', heel, m.sole, `${name}Foot`)
  }
}

/** Point on the shaft: `t` 0 at the ankle, 1 at the cuff; measured on the leg so it never clips. */
function shaftSurface(T, legs, side) {
  const samples = [0.12, 0.15, 0.18, 0.21, SHAFT.top].map((y) => legRadius(legs, side, y))
  const curve = (pick) => new T.CatmullRomCurve3(samples.map((s) => new T.Vector3(pick(s), s.center[1], s.center[2])))
  const radii = curve((s) => s.radius)
  const centers = curve((s) => s.center[0])
  return (angle, t, lift = 0) => {
    const y = T.MathUtils.lerp(SHAFT.bottom, SHAFT.top, t)
    const k = T.MathUtils.clamp((y - 0.12) / (SHAFT.top - 0.12), 0, 1)
    const { x: radius, z } = radii.getPoint(k)
    const instep = 1 - T.MathUtils.smoothstep(y, SHAFT.bottom, 0.13)
    const r = radius + 0.0095 - instep * 0.01 + lift
    const forward = Math.max(0, Math.sin(angle)) * instep * 0.024
    return [centers.getPoint(k).x + Math.cos(angle) * r, y, z + Math.sin(angle) * r + forward]
  }
}

function shaft(T, at) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 64, 32, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(Math.atan2(p.getZ(i), p.getX(i)), p.getY(i) + 0.5))
  geometry.computeVertexNormals()
  return geometry
}
