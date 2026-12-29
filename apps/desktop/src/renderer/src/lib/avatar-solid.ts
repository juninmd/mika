import { isStageFree } from './stage'

/**
 * Is there a piece of Mika under the pointer? The avatar canvas covers the whole window, so only the alpha
 * of its picture tells. The render loop reads a few pixels around the pointer after a frame, without
 * waiting for the GPU: the answer lands a frame or two later.
 */
const SAMPLE_MS = 60
/** Around the pointer, in CSS px each way: thin fingers and hair stay easy to grab. */
const REACH = 3
/** Softer than this is a glow or the fringe of an outline, not her. */
const SOLID_ALPHA = 40

let aim: { x: number; y: number } | null = null
let solid = false
const listeners = new Set<() => void>()

export function aimAvatarProbe(clientX: number, clientY: number): void {
  aim = { x: clientX, y: clientY }
}

export const isAvatarSolid = (): boolean => solid

export function onAvatarSolidChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function settle(next: boolean): void {
  if (next === solid) return
  solid = next
  for (const listener of listeners) listener()
}

export function hasSolidPixel(rgba: ArrayLike<number>): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > SOLID_ALPHA) return true
  return false
}

/** Pixels to read around a point of the canvas, clipped to it; WebGL counts rows from the bottom. */
export function probeRect(
  at: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
  buffer: { width: number; height: number },
): { x: number; y: number; width: number; height: number } | null {
  if (box.width <= 0 || box.height <= 0) return null
  const [sx, sy] = [buffer.width / box.width, buffer.height / box.height]
  const [cx, cy] = [(at.x - box.left) * sx, (at.y - box.top) * sy]
  const left = Math.max(0, Math.floor(cx - REACH * sx))
  const right = Math.min(buffer.width, Math.ceil(cx + REACH * sx))
  const top = Math.max(0, Math.floor(cy - REACH * sy))
  const bottom = Math.min(buffer.height, Math.ceil(cy + REACH * sy))
  if (right <= left || bottom <= top) return null
  return { x: left, y: buffer.height - bottom, width: right - left, height: bottom - top }
}

/** One per WebGL context. `sample` must run in the same task as the draw: the picture is gone after it. */
export class AvatarProbe {
  private readonly pixels: WebGLBuffer | null
  private pending: { fence: WebGLSync; bytes: number } | null = null
  private sampledAt = 0

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.pixels = gl.createBuffer()
  }

  sample(now: number): void {
    if (!isStageFree()) return
    this.collect()
    if (!aim || this.pending || now - this.sampledAt < SAMPLE_MS) return
    this.sampledAt = now
    const { gl, canvas } = this
    const rect = probeRect(aim, canvas.getBoundingClientRect(), canvas)
    if (!rect) {
      settle(false)
      return
    }
    const framebuffer = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels)
    const bytes = rect.width * rect.height * 4
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ)
    gl.readPixels(rect.x, rect.y, rect.width, rect.height, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (fence) this.pending = { fence, bytes }
  }

  private collect(): void {
    if (!this.pending) return
    const { gl } = this
    const { fence, bytes } = this.pending
    const status = gl.clientWaitSync(fence, 0, 0)
    if (status === gl.TIMEOUT_EXPIRED) return
    gl.deleteSync(fence)
    this.pending = null
    if (status === gl.WAIT_FAILED) return
    const rgba = new Uint8Array(bytes)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rgba)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    settle(hasSolidPixel(rgba))
  }

  dispose(): void {
    if (this.pending) this.gl.deleteSync(this.pending.fence)
    this.pending = null
    this.gl.deleteBuffer(this.pixels)
    settle(false)
  }
}

const dot = { canvas: null as HTMLCanvasElement | null }

/** The same question for a flat picture (`object-contain`, standing on the bottom of its box). */
export function isPictureSolid(img: HTMLImageElement, clientX: number, clientY: number): boolean {
  const box = img.getBoundingClientRect()
  const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight)
  if (!Number.isFinite(scale) || scale <= 0) return false
  const x = (clientX - box.left - (box.width - img.naturalWidth * scale) / 2) / scale
  const y = (clientY - box.bottom) / scale + img.naturalHeight
  dot.canvas ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const ctx = dot.canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return true
  ctx.clearRect(0, 0, 1, 1)
  ctx.drawImage(img, x, y, 1, 1, 0, 0, 1, 1)
  return hasSolidPixel(ctx.getImageData(0, 0, 1, 1).data)
}
