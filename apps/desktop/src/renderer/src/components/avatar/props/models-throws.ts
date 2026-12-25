/** What she throws or fights with. Origin of each model: where the hand holds it. */
import * as THREE from 'three'
import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { glow, group, paint, part, stretch, toon, turned, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildTomato(): THREE.Group {
  const fruit = part(new THREE.SphereGeometry(0.036, 24, 16), toon(FX.tomato))
  fruit.scale.y = 0.84
  const shine = part(new THREE.SphereGeometry(0.009, 10, 8), glow(FX.white, 0.45), [0.014, 0.017, 0.024])
  const tomato = group(fruit, shine, part(new THREE.CylinderGeometry(0.0025, 0.003, 0.012, 8), toon(FX.leafDeep)))
  tomato.children[2].position.y = 0.035
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    tomato.add(
      part(
        new THREE.BoxGeometry(0.024, 0.003, 0.008),
        toon(FX.leaf),
        [Math.cos(angle) * 0.011, 0.029, Math.sin(angle) * 0.011],
        [0, -angle, 0.25],
      ),
    )
  }
  return tomato
}

export function buildSnowball(): THREE.Group {
  const ball = new THREE.IcosahedronGeometry(0.045, 8)
  const position = ball.attributes.position
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const lump = 1 + 0.05 * Math.sin(x * 190) * Math.cos(y * 170) + 0.04 * Math.sin(z * 230)
    position.setXYZ(i, x * lump, y * lump, z * lump)
  }
  ball.computeVertexNormals()
  return group(part(ball, toon(FX.snow)))
}

export function buildPie(): THREE.Group {
  const tin = part(
    turned([
      [0, 0],
      [0.068, 0],
      [0.088, 0.024],
      [0.092, 0.024],
    ]),
    toon(FX.steel),
  )
  const crust = part(new THREE.TorusGeometry(0.084, 0.009, 10, 28), toon(FX.crust), [0, 0.027, 0], [Math.PI / 2, 0, 0])
  const cream = part(
    turnedSmooth([
      [0.084, 0.022],
      [0.074, 0.044],
      [0.045, 0.054],
      [0, 0.058],
    ]),
    toon(FX.cream),
  )
  const pie = group(tin, crust, cream)
  const swirl = turnedSmooth([
    [0.018, 0],
    [0.021, 0.006],
    [0.012, 0.017],
    [0, 0.03],
  ])
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2
    pie.add(part(swirl.clone(), toon(FX.white), [Math.cos(angle) * 0.06, 0.046, Math.sin(angle) * 0.06]))
  }
  swirl.dispose()
  pie.add(part(new THREE.SphereGeometry(0.014, 14, 10), toon(FX.cherry), [0, 0.07, 0]))
  return pie
}

export function buildWaterBalloon(): THREE.Group {
  const skin = part(
    turnedSmooth([
      [0, -0.056],
      [0.032, -0.05],
      [0.052, -0.022],
      [0.05, 0.012],
      [0.03, 0.044],
      [0.008, 0.062],
      [0.004, 0.066],
    ]),
    toon(FX.water, 0.86),
  )
  const knot = part(new THREE.ConeGeometry(0.012, 0.014, 10), toon(FX.waterDeep), [0, 0.07, 0])
  const shine = part(new THREE.SphereGeometry(0.012, 10, 8), glow(FX.white, 0.5), [0.02, 0.018, 0.034])
  return group(skin, knot, shine)
}

/** Water is heavy: the balloon wobbles with every move. */
export function wobble(root: THREE.Object3D, { time }: PropClock): void {
  const squash = Math.sin(time * 13) * 0.07
  root.scale.multiply(new THREE.Vector3(1 + squash, 1 - squash, 1 + squash))
}

export function buildBucket(): THREE.Group {
  const shell = part(
    turned([
      [0, -0.085],
      [0.068, -0.085],
      [0.092, 0.075],
      [0.097, 0.075],
      [0.097, 0.083],
    ]),
    toon(FX.steel),
  )
  ;(shell.material as THREE.Material).side = THREE.DoubleSide
  const paintTop = part(new THREE.CircleGeometry(0.087, 28), toon(FX.pink), [0, 0.06, 0], [-Math.PI / 2, 0, 0])
  paintTop.name = 'paint'
  const bucket = group(shell, paintTop)
  // Drips of the other colours over the rim, so the bucket already tells what is coming.
  PARTY_COLORS.forEach((color, i) => {
    const angle = (i / PARTY_COLORS.length) * Math.PI * 2 + 0.3
    const drip = part(new THREE.CapsuleGeometry(0.009, 0.03 + (i % 3) * 0.018, 4, 8), toon(color), [
      Math.cos(angle) * 0.094,
      0.055 - (i % 3) * 0.008,
      Math.sin(angle) * 0.094,
    ])
    bucket.add(drip)
  })
  return bucket
}

/** Tips toward the viewer on the throw; the paint is gone after it. */
export function tipBucket(root: THREE.Object3D, { progress }: PropClock): void {
  const back = stretch(progress, 0.3, 0.42) * (1 - stretch(progress, 0.44, 0.53))
  const tip = stretch(progress, 0.45, 0.54) * (1 - 0.35 * stretch(progress, 0.62, 0.72))
  root.rotation.set(tip * 1.35 - back * 0.3, 0, back * 0.35)
  const paintTop = root.getObjectByName('paint')
  if (paintTop) paintTop.visible = progress < 0.52
}

export function buildPaintBlob(): THREE.Group {
  const blob = group()
  PARTY_COLORS.forEach((color, i) => {
    const angle = i * 2.4
    const reach = 0.02 + (i % 3) * 0.016
    blob.add(
      part(new THREE.SphereGeometry(0.03 - (i % 3) * 0.005, 28, 20), toon(color), [
        Math.cos(angle) * reach,
        Math.sin(angle) * reach,
        (i % 2) * 0.02,
      ]),
    )
  })
  return blob
}

export function buildEnergyOrb(): THREE.Group {
  const halo = paint(128, (g, s) => {
    const light = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    light.addColorStop(0, FX.white)
    light.addColorStop(0.3, withAlpha(FX.sky, 0.9))
    light.addColorStop(1, withAlpha(FX.water, 0))
    g.fillStyle = light
    g.fillRect(0, 0, s, s)
  })
  const aura = part(new THREE.PlaneGeometry(0.34, 0.34), glow(FX.white, 0.95, halo))
  const core = part(new THREE.SphereGeometry(0.045, 24, 16), new THREE.MeshBasicMaterial({ color: FX.bolt }))
  const rings = [0, 1, 2].map((i) =>
    part(new THREE.TorusGeometry(0.075, 0.0025, 6, 40), glow(FX.sky, 0.9), [0, 0, 0], [i * 1.05, i * 0.8, 0]),
  )
  return group(aura, core, ...rings)
}

/** The ball swells while she charges it and never stops spinning. */
export function chargeOrb(root: THREE.Object3D, { progress, time }: PropClock): void {
  const charge = THREE.MathUtils.smoothstep(progress, 0.14, 0.46)
  root.scale.multiplyScalar(0.3 + charge * 0.85 + Math.sin(time * 34) * 0.04)
  root.children.slice(2).forEach((ring, i) => {
    ring.rotation.x = time * (4 + i)
    ring.rotation.y = time * (3 - i * 2)
  })
}

export function buildFlame(): THREE.Group {
  const layer = (color: string, radius: number, height: number) =>
    part(
      turnedSmooth([
        [0, -radius],
        [radius * 0.8, -radius * 0.6],
        [radius, 0],
        [radius * 0.62, height * 0.45],
        [0.001, height],
      ]),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    )
  return group(
    layer(FX.flame, 0.045, 0.13),
    layer(FX.orange, 0.036, 0.095),
    layer(FX.lemon, 0.026, 0.065),
    layer(FX.flameCore, 0.015, 0.035),
  )
}

export function flicker(root: THREE.Object3D, { time }: PropClock): void {
  root.children.forEach((layer, i) => {
    layer.scale.y = 1 + Math.sin(time * (17 + i * 5) + i) * 0.16
    layer.rotation.z = Math.sin(time * (9 + i * 3)) * 0.08
  })
}

const SUITS = ['♥', '♠', '♦', '♣', '♥'] as const

function cardFace(index: number): THREE.CanvasTexture {
  return paint(256, (g, s) => {
    g.fillStyle = FX.white
    g.fillRect(0, 0, s, s)
    g.strokeStyle = FX.creamShade
    g.lineWidth = 8
    g.strokeRect(6, 6, s - 12, s - 12)
    g.fillStyle = index % 2 ? FX.ink : FX.cherry
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    // The face is square on the canvas and 5:7 on the card: draw the suit squeezed so it lands round.
    g.save()
    g.translate(s / 2, s / 2)
    g.scale(1.4, 1)
    g.font = '120px serif'
    g.fillText(SUITS[index], 0, 6)
    g.font = '40px serif'
    g.fillText(SUITS[index], -66, -94)
    g.fillText(SUITS[index], 66, 100)
    g.restore()
  })
}

function cardBack(): THREE.CanvasTexture {
  return paint(256, (g, s) => {
    g.fillStyle = FX.white
    g.fillRect(0, 0, s, s)
    g.fillStyle = FX.violetDeep
    g.fillRect(18, 13, s - 36, s - 26)
    g.strokeStyle = FX.gold
    g.lineWidth = 5
    g.strokeRect(36, 26, s - 72, s - 52)
    g.fillStyle = FX.gold
    g.beginPath()
    for (const [x, y] of [
      [0.5, 0.32],
      [0.72, 0.5],
      [0.5, 0.68],
      [0.28, 0.5],
    ])
      g.lineTo(x * s, y * s)
    g.fill()
  })
}

export function buildCard(index = 0): THREE.Group {
  const sheet = new THREE.PlaneGeometry(0.062, 0.087)
  const face = part(sheet, new THREE.MeshBasicMaterial({ map: cardFace(index) }))
  const back = part(sheet.clone(), new THREE.MeshBasicMaterial({ map: cardBack() }), [0, 0, -0.0006], [0, Math.PI, 0])
  return group(face, back)
}

export function buildCardFan(): THREE.Group {
  const fan = group()
  for (let i = 0; i < SUITS.length; i++) {
    const card = buildCard(i)
    card.position.y = 0.052
    const slot = group(card)
    slot.rotation.z = (2 - i) * 0.3
    slot.position.z = i * 0.0025
    fan.add(slot)
  }
  return fan
}

/** The fan opens card by card. */
export function openFan(root: THREE.Object3D, { progress }: PropClock): void {
  const open = THREE.MathUtils.smoothstep(progress, 0.12, 0.26)
  root.children.forEach((slot, i) => {
    slot.rotation.z = (2 - i) * 0.3 * open
  })
}
