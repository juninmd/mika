import { ACP_MAX_IMAGES, type AcpPromptImage } from '@mika/sdk/contracts'
import { useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { readPromptImage } from './prompt-image'

/** Images waiting to go with the next request. */
export function usePromptImages(onError: (message: string) => void) {
  const { t } = useI18n()
  const [images, setImages] = useState<AcpPromptImage[]>([])

  const addImages = async (files: File[]) => {
    const read = (await Promise.all(files.map(readPromptImage))).filter((image) => image !== null)
    const room = Math.max(0, ACP_MAX_IMAGES - images.length)
    setImages((current) => [...current, ...read].slice(0, ACP_MAX_IMAGES))
    const refused = files.length - Math.min(read.length, room)
    if (refused > 0) onError(t('settings.acp.composer.imagesRefused', { count: refused }))
  }

  /** A queued request being edited joins the draft, which may have images of its own. */
  const putImagesBack = (returned: AcpPromptImage[]) => {
    const refused = images.length + returned.length - ACP_MAX_IMAGES
    setImages((current) => [...returned, ...current].slice(0, ACP_MAX_IMAGES))
    if (refused > 0) onError(t('settings.acp.composer.imagesRefused', { count: refused }))
  }

  return {
    images,
    putImagesBack,
    addImages,
    removeImage: (index: number) => setImages((current) => current.filter((_, position) => position !== index)),
    setImages,
  }
}
