import * as THREE from 'three'

const SCALE_SPEED = 5.2
const SCREEN_FPS_SEC = 1 / 8

const toon = (color: string, emissive?: string, emissiveIntensity = 0) =>
  new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    ...(emissive ? { emissive: new THREE.Color(emissive), emissiveIntensity } : {}),
  })

/** Ergonomic desk chair tucked under Mika's seated hips (`hipsY: -0.42`). */
function buildChair(): THREE.Group {
  const chair = new THREE.Group()
  const seatMat = toon('#2c3248')
  const trimMat = toon('#5b6b94')
  const metalMat = toon('#1f2433')

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.4), seatMat)
  seat.position.set(0, 0.42, -0.05)

  const cushionTrim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.42), trimMat)
  cushionTrim.position.set(0, 0.405, -0.05)

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.055), seatMat)
  backrest.position.set(0, 0.69, -0.24)
  backrest.rotation.x = -0.12

  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.06), trimMat)
  headrest.position.set(0, 0.94, -0.27)
  headrest.rotation.x = -0.12

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.34, 12), metalMat)
  stem.position.set(0, 0.22, -0.05)

  const base = new THREE.Group()
  base.position.set(0, 0.04, -0.05)
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.24), metalMat)
    leg.position.set(Math.sin(angle) * 0.12, 0, Math.cos(angle) * 0.12)
    leg.rotation.y = angle
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10), trimMat)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(Math.sin(angle) * 0.22, -0.015, Math.cos(angle) * 0.22)
    base.add(leg, wheel)
  }

  chair.add(seat, cushionTrim, backrest, headrest, stem, base)
  return chair
}

/** Minimalist desk in front of Mika with a sleek laptop whose glowing screen shows live code. */
function buildDeskAndLaptop(): { desk: THREE.Group; screenMesh: THREE.Mesh } {
  const desk = new THREE.Group()
  const topMat = toon('#3a3650')
  const edgeMat = toon('#64d2ff', '#27a4e0', 0.35)
  const legMat = toon('#242736')

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.44), topMat)
  top.position.set(0, 0.66, 0.46)

  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.012, 0.445), edgeMat)
  edge.position.set(0, 0.642, 0.46)

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.65, 0.36), legMat)
  leftLeg.position.set(-0.4, 0.325, 0.46)

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.65, 0.36), legMat)
  rightLeg.position.set(0.4, 0.325, 0.46)

  const laptop = new THREE.Group()
  laptop.position.set(0, 0.688, 0.41)

  const bodyMat = toon('#1d2130')
  const keysMat = toon('#3c4461')
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.016, 0.24), bodyMat)
  const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.004, 0.12), keysMat)
  keyboard.position.set(0, 0.01, -0.025)

  const lidPivot = new THREE.Group()
  lidPivot.position.set(0, 0.008, 0.115)
  lidPivot.rotation.x = 0.28

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.012), bodyMat)
  lid.position.set(0, 0.115, 0)

  // Glowing emblem on the back of the lid so the viewer reads "computer" from the front camera.
  const backGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.028, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#64d2ff'), toneMapped: false }),
  )
  backGlow.position.set(0, 0.118, 0.007)

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#0f172a'), toneMapped: false }),
  )
  // Faces Mika (-Z) so she looks straight into her editor while typing.
  screenMesh.position.set(0, 0.115, -0.007)
  screenMesh.rotation.y = Math.PI

  lidPivot.add(lid, backGlow, screenMesh)
  laptop.add(base, keyboard, lidPivot)
  desk.add(top, edge, leftLeg, rightLeg, laptop)
  return { desk, screenMesh }
}

const CODE_COLORS = ['#64d2ff', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#cbd5e1']

function drawCodeScreen(ctx: CanvasRenderingContext2D, w: number, h: number, elapsed: number): void {
  ctx.fillStyle = '#0d1321'
  ctx.fillRect(0, 0, w, h)

  // Top bar
  ctx.fillStyle = '#192238'
  ctx.fillRect(0, 0, w, 24)
  for (const [i, color] of ['#f87171', '#fbbf24', '#34d399'].entries()) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(14 + i * 14, 12, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  // Scrolling syntax-colored code lines
  const rowH = 14
  const scroll = Math.floor(elapsed * 2.2)
  const visibleRows = Math.floor((h - 44) / rowH)
  for (let i = 0; i < visibleRows; i++) {
    const lineIndex = i + scroll
    const y = 32 + i * rowH
    const indent = ((lineIndex * 3) % 4) * 14
    const segments = 2 + (lineIndex % 3)
    let x = 14 + indent
    for (let s = 0; s < segments; s++) {
      const segW = 24 + ((lineIndex * 17 + s * 29) % 5) * 14
      ctx.fillStyle = CODE_COLORS[(lineIndex + s) % CODE_COLORS.length]
      ctx.fillRect(x, y, Math.min(segW, w - x - 12), 7)
      x += segW + 8
      if (x >= w - 18) break
    }
  }

  // Blinking cursor bar
  if (Math.floor(elapsed * 2.5) % 2 === 0) {
    ctx.fillStyle = '#64d2ff'
    ctx.fillRect(14 + ((scroll * 7) % 80), 32 + (visibleRows - 1) * rowH, 6, 10)
  }

  // Subtle status footer
  ctx.fillStyle = '#134e4a'
  ctx.fillRect(0, h - 14, w, 14)
  ctx.fillStyle = '#5eead4'
  ctx.fillRect(8, h - 9, 44, 4)
}

/**
 * Anime-styled coding workstation (chair + desk + laptop with animated code screen) that pops in
 * whenever an ACP coding session is active. Screen canvas texture is created lazily in the browser
 * so `new VrmAvatar()` stays safe in Node unit tests.
 */
export class VrmCodingDesk {
  private readonly root = new THREE.Group()
  private readonly screenMesh: THREE.Mesh
  private screenCanvas?: HTMLCanvasElement
  private screenCtx?: CanvasRenderingContext2D
  private screenTexture?: THREE.CanvasTexture
  private presence = 0
  private lastScreenDraw = -1

  constructor(scene: THREE.Scene) {
    const chair = buildChair()
    const { desk, screenMesh } = buildDeskAndLaptop()
    this.screenMesh = screenMesh
    this.root.add(chair, desk)
    this.root.visible = false
    this.root.scale.setScalar(0.001)
    scene.add(this.root)
  }

  update(dt: number, elapsed: number, active: boolean): void {
    const target = active ? 1 : 0
    this.presence += (target - this.presence) * (1 - Math.exp(-dt * SCALE_SPEED))
    if (Math.abs(target - this.presence) < 0.002) this.presence = target
    this.root.visible = this.presence > 0.01
    if (!this.root.visible) return

    // Soft anime overshoot as the desk pops in around her.
    const t = this.presence
    const scale = Math.max(0.001, t < 1 ? 1 - (1 - t) ** 3 : 1)
    this.root.scale.setScalar(scale)

    if (elapsed - this.lastScreenDraw >= SCREEN_FPS_SEC) {
      this.ensureScreenTexture()
      if (this.screenCtx && this.screenCanvas && this.screenTexture) {
        drawCodeScreen(this.screenCtx, this.screenCanvas.width, this.screenCanvas.height, elapsed)
        this.screenTexture.needsUpdate = true
      }
      this.lastScreenDraw = elapsed
    }
  }

  private ensureScreenTexture(): void {
    if (this.screenTexture || typeof document === 'undefined') return
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 160
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const mat = this.screenMesh.material as THREE.MeshBasicMaterial
    mat.map = texture
    mat.color.set('#ffffff')
    mat.needsUpdate = true
    this.screenCanvas = canvas
    this.screenCtx = ctx
    this.screenTexture = texture
  }

  dispose(): void {
    this.root.parent?.remove(this.root)
    this.root.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      const material = mesh.material as THREE.MeshBasicMaterial
      material.map?.dispose()
      material.dispose()
    })
    this.screenTexture = undefined
    this.screenCtx = undefined
    this.screenCanvas = undefined
  }
}
