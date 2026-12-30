import {
  ACP_IMAGE_TYPES,
  ACP_MAX_IMAGE_BYTES,
  type AcpPickedFile,
  type AcpPromptImage,
  type AcpSessionMetadata,
  type AcpSessionPromptRequest,
} from '@mika/sdk/contracts'
import { readsImages } from '../../src/lib/acp-session-helpers'
import type { AcpAttachedImage, AcpRequest } from '../../src/store/useAcpQueueStore'

const PREVIEW_SIDE = 480

export const readAs = (file: Blob) =>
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

/** Null for anything that goes to the agent as a file. */
export async function imageFromPicked({ path, name, image }: AcpPickedFile): Promise<AcpAttachedImage | null> {
  if (!image) return null
  const bytes = Uint8Array.from(atob(image.data), (char) => char.charCodeAt(0))
  const read = await readPromptImage(new File([bytes], name, { type: image.mimeType }))
  return read && { ...read, path }
}

/** An agent that does not read images still opens the ones it can find on disk. */
export function promptPayload(
  session: AcpSessionMetadata | undefined,
  { text, images, files }: AcpRequest,
): Omit<AcpSessionPromptRequest, 'sessionId'> {
  const asFiles = session && !readsImages(session) ? images.flatMap((image) => image.path ?? []) : []
  const asImages = images.filter((image) => !image.path || !asFiles.includes(image.path))
  const paths = [...files.map((file) => file.path), ...asFiles]
  return {
    text,
    ...(asImages.length > 0 && { images: asImages.map(({ path: _path, ...image }) => image) }),
    ...(paths.length > 0 && { files: paths }),
  }
}
