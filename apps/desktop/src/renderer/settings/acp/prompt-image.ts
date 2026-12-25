import { ACP_IMAGE_TYPES, ACP_MAX_IMAGE_BYTES, type AcpPromptImage } from '@mika/sdk/contracts'

const PREVIEW_SIDE = 480

const readAs = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

async function drawPreview(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, PREVIEW_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  // JPEG because WebKit does not encode WebP; it answers a much larger PNG instead.
  return canvas.toDataURL('image/jpeg', 0.8)
}

const typeOf = (file: File) => ACP_IMAGE_TYPES.find((type) => type === file.type)

/** Null when the agent could not receive the file: not an image, too large, or one that does not open. */
export async function readPromptImage(file: File): Promise<AcpPromptImage | null> {
  const mimeType = typeOf(file)
  if (!mimeType || file.size > ACP_MAX_IMAGE_BYTES) return null
  try {
    const [url, preview] = await Promise.all([readAs(file), drawPreview(file)])
    return { mimeType, data: url.slice(url.indexOf(',') + 1), preview }
  } catch {
    return null
  }
}
