import { describe, expect, it } from 'vitest'
import type { AppAttachmentPreview } from '../../components/app/app-shell.types'
import { imagePreviewsOf, replayImagePreviews } from '../attachment-replay'

const PREVIEW: AppAttachmentPreview = {
  mimeType: 'image/png',
  preview: 'data:image/jpeg;base64,UHJldmlldw==',
}

describe('replayImagePreviews', () => {
  it('replays a stored thumbnail using the data URL MIME that matches its real bytes', () => {
    expect(replayImagePreviews([PREVIEW])).toEqual({
      attachments: [{ type: 'image', mimeType: 'image/jpeg', data: 'UHJldmlldw==' }],
      previews: [PREVIEW],
    })
  })

  it('drops PDF chips, malformed data URLs, disallowed MIMEs and images over the preview cap', () => {
    const oversized = `data:image/jpeg;base64,${'A'.repeat(140_000)}`
    const previews: AppAttachmentPreview[] = [
      { pdf: 'ata.pdf' },
      { mimeType: 'image/svg+xml' as never, preview: 'data:image/png;base64,UHJldmlldw==' },
      { mimeType: 'image/png', preview: 'https://example.com/a.png' },
      { mimeType: 'image/png', preview: 'data:image/jpeg;base64,!!!' },
      { mimeType: 'image/png', preview: oversized },
      PREVIEW,
    ]
    expect(replayImagePreviews(previews)).toEqual({
      attachments: [{ type: 'image', mimeType: 'image/jpeg', data: 'UHJldmlldw==' }],
      previews: [PREVIEW],
    })
    expect(imagePreviewsOf(previews)).toEqual([PREVIEW])
  })

  it('caps a regenerated turn at four images, the same limit as the composer', () => {
    const replay = replayImagePreviews(Array.from({ length: 6 }, () => PREVIEW))
    expect(replay.attachments).toHaveLength(4)
    expect(replay.previews).toHaveLength(4)
  })
})
