import {
  CHAT_ATTACHMENT_MIME_TYPES,
  CHAT_MAX_ATTACHMENTS,
  type ChatAttachment,
  type ChatAttachmentMimeType,
} from '@mika/sdk/contracts'
import type { AppAttachmentPreview } from '../components/app/app-shell.types'

const IMAGE_PREVIEW_DATA_URL = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/
const MAX_PREVIEW_BYTES = 100 * 1024

type ReplayableImage = {
  preview: AppAttachmentPreview
  mimeType: ChatAttachmentMimeType
  data: string
}

function isAllowedMime(value: string): value is ChatAttachmentMimeType {
  return (CHAT_ATTACHMENT_MIME_TYPES as readonly string[]).includes(value)
}

function decodedBytes(payload: string): number {
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return (payload.length / 4) * 3 - padding
}

/** Persisted rows are hostile input: only a real image data URL with an allowed MIME is replayable. */
function replayableImage(preview: AppAttachmentPreview): ReplayableImage | null {
  if ('pdf' in preview || !isAllowedMime(preview.mimeType)) return null
  const match = IMAGE_PREVIEW_DATA_URL.exec(preview.preview)
  const mime = match?.[1]
  const data = match?.[2]
  if (!mime || !data || !isAllowedMime(mime) || data.length % 4 !== 0) return null
  const bytes = decodedBytes(data)
  if (bytes <= 0 || bytes > MAX_PREVIEW_BYTES) return null
  return { preview: { mimeType: preview.mimeType, preview: preview.preview }, mimeType: mime, data }
}

function replayableImages(previews: readonly AppAttachmentPreview[] | undefined): ReplayableImage[] {
  const images: ReplayableImage[] = []
  for (const preview of previews ?? []) {
    if (images.length >= CHAT_MAX_ATTACHMENTS) break
    const image = replayableImage(preview)
    if (image) images.push(image)
  }
  return images
}

/** Image chips carried with a history turn; PDF chips are not resendable until their data is persisted. */
export function imagePreviewsOf(previews: readonly AppAttachmentPreview[] | undefined): AppAttachmentPreview[] {
  return replayableImages(previews).map((image) => image.preview)
}

export type ReplayableAttachments = {
  attachments: ChatAttachment[]
  previews: AppAttachmentPreview[]
}

/**
 * Turns stored image thumbnails back into sendable attachments for edit/regenerate/retry.
 * The data URL decides the attachment MIME because the backend verifies it against the real bytes;
 * the outer `mimeType` still describes the original upload for the history chip.
 */
export function replayImagePreviews(previews: readonly AppAttachmentPreview[] | undefined): ReplayableAttachments {
  const images = replayableImages(previews)
  return {
    attachments: images.map((image) => ({ type: 'image', mimeType: image.mimeType, data: image.data })),
    previews: images.map((image) => image.preview),
  }
}
