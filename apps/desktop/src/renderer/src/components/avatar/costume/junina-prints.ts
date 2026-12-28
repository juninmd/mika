/** Fabrics of the festa junina: flowered chita for the skirt, red check for the blouse. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'

const WIDTH = 512
const HEIGHT = 256
const TAU = Math.PI * 2

function flower(g: CanvasRenderingContext2D, x: number, y: number, size: number, petal: string, heart: string): void {
  // Drawn again on the other side of the seam: the print goes all the way round her.
  for (const shift of [-WIDTH, 0, WIDTH]) {
    g.fillStyle = petal
    for (let i = 0; i < 6; i++) {
      const turn = (i / 6) * TAU + x
      g.beginPath()
      g.ellipse(
        x + shift + Math.cos(turn) * size * 0.55,
        y + Math.sin(turn) * size * 0.55,
        size * 0.5,
        size * 0.36,
        turn,
        0,
        TAU,
      )
      g.fill()
    }
    g.fillStyle = heart
    g.beginPath()
    g.arc(x + shift, y, size * 0.3, 0, TAU)
    g.fill()
  }
}

function leaf(g: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number): void {
  g.fillStyle = FX.leaf
  g.beginPath()
  g.ellipse(x, y, size, size * 0.38, turn, 0, TAU)
  g.fill()
}

/** Zigzag ribbon and scalloped lace along the lower edge of a ruffle; what is outside the scallops is see-through. */
function trim(g: CanvasRenderingContext2D, ribbon: string): void {
  const lace = HEIGHT * 0.86
  g.clearRect(0, lace, WIDTH, HEIGHT - lace)
  g.fillStyle = FX.white
  g.fillRect(0, lace - 6, WIDTH, 14)
  for (let x = 16; x < WIDTH; x += 32) {
    g.beginPath()
    g.arc(x, lace + 8, 17, 0, Math.PI)
    g.fill()
  }
  g.strokeStyle = ribbon
  g.lineWidth = 11
  g.lineJoin = 'round'
  g.beginPath()
  for (let i = 0; i <= 32; i++) g.lineTo(i * 16, lace - (i % 2 ? 34 : 18))
  g.stroke()
}

function texture(draw: (g: CanvasRenderingContext2D) => void, width = WIDTH, height = HEIGHT): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (g) draw(g)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 8
  return map
}

/** One ruffle, hem included. */
export function chitaTexture(ground: string, petals: readonly string[], ribbon: string): THREE.CanvasTexture {
  return texture((g) => {
    g.fillStyle = ground
    g.fillRect(0, 0, WIDTH, HEIGHT)
    for (let i = 0; i < 7; i++) {
      const [x, y] = [(i + 0.5) * (WIDTH / 7), HEIGHT * (i % 2 ? 0.22 : 0.52)]
      leaf(g, x - 34, y + 20, 19, 0.6)
      leaf(g, x + 34, y + 14, 19, -0.7)
      flower(g, x, y, 33, petals[i % petals.length], FX.lemon)
      flower(g, x + 30, HEIGHT * (i % 2 ? 0.58 : 0.16), 13, FX.white, FX.orange)
    }
    trim(g, ribbon)
  })
}

/** Woven check: red on white, darker where the bands cross. */
export function checkTexture(): THREE.CanvasTexture {
  return texture(
    (g) => {
      g.fillStyle = FX.cream
      g.fillRect(0, 0, 128, 128)
      g.fillStyle = FX.cherry
      g.globalAlpha = 0.62
      g.fillRect(0, 0, 64, 128)
      g.fillRect(0, 0, 128, 64)
      g.globalAlpha = 1
      g.fillStyle = FX.lemon
      g.fillRect(94, 0, 5, 128)
      g.fillRect(0, 94, 128, 5)
    },
    128,
    128,
  )
}
