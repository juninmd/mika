import * as THREE from 'three'

const WIDTH = 0.064
const HEIGHT = 0.092
const CORNER = 0.006
const PIXELS_PER_METER = 4_000

type Draw = (g: CanvasRenderingContext2D, width: number, height: number) => void

function paint(draw: Draw): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * PIXELS_PER_METER
  canvas.height = HEIGHT * PIXELS_PER_METER
  const g = canvas.getContext('2d')
  if (g) draw(g, canvas.width, canvas.height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** White frame, wine field, gold lattice and a sakura in the middle. */
const drawBack: Draw = (g, width, height) => {
  g.fillStyle = '#fffaf2'
  g.fillRect(0, 0, width, height)
  g.save()
  g.beginPath()
  g.roundRect(16, 16, width - 32, height - 32, 14)
  g.clip()
  g.fillStyle = '#a3234f'
  g.fillRect(0, 0, width, height)
  g.strokeStyle = '#e9b872'
  g.lineWidth = 3
  for (let x = -height; x < width + height; x += 30) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x + height, height)
    g.moveTo(x, 0)
    g.lineTo(x - height, height)
    g.stroke()
  }
  g.restore()
  g.translate(width / 2, height / 2)
  g.fillStyle = '#fffaf2'
  g.beginPath()
  g.arc(0, 0, 54, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#f28ab2'
  for (let petal = 0; petal < 5; petal++) {
    g.beginPath()
    g.ellipse(0, -24, 14, 22, 0, 0, Math.PI * 2)
    g.fill()
    g.rotate((Math.PI * 2) / 5)
  }
  g.fillStyle = '#e9b872'
  g.beginPath()
  g.arc(0, 0, 9, 0, Math.PI * 2)
  g.fill()
}

/** The side she sees: her real cards stay on the table, so this one gives nothing away. */
const drawFace: Draw = (g, width, height) => {
  g.fillStyle = '#fffaf2'
  g.fillRect(0, 0, width, height)
  g.fillStyle = '#c8264a'
  g.beginPath()
  g.moveTo(width / 2, height / 2 - 62)
  g.lineTo(width / 2 + 44, height / 2)
  g.lineTo(width / 2, height / 2 + 62)
  g.lineTo(width / 2 - 44, height / 2)
  g.fill()
}

function cardGeometry(): THREE.ShapeGeometry {
  const [w, h, r] = [WIDTH / 2, HEIGHT / 2, CORNER]
  const outline = new THREE.Shape()
  outline.moveTo(-w + r, -h)
  outline.lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r)
  outline.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
  outline.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r)
  outline.lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h)
  const geometry = new THREE.ShapeGeometry(outline, 4)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / WIDTH + 0.5, position.getY(i) / HEIGHT + 0.5)
  }
  return geometry
}

/** One playing card, upright, its back toward +Z; `blind` has no face to show. */
export function buildTrucoCard({ blind = false } = {}): THREE.Group {
  const side = (draw: Draw) => new THREE.Mesh(cardGeometry(), new THREE.MeshToonMaterial({ map: paint(draw) }))
  const back = side(drawBack)
  const face = side(blind ? drawBack : drawFace)
  face.rotation.y = Math.PI
  face.position.z = -0.0004
  return new THREE.Group().add(back, face)
}
