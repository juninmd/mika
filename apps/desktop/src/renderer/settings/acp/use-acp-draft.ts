import { ACP_MAX_FILES, ACP_MAX_IMAGES, type AcpPickedFile } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import type { AcpAttachedFile, AcpAttachedImage, AcpRequest } from '../../src/store/useAcpQueueStore'
import { imageFromPicked, readPromptImage } from './prompt-attachments'

/** The request being written: its text and what goes with it. */
export function useAcpDraft(canReadImages: boolean, onError: (message: string) => void) {
  const { t } = useI18n()
  const [draft, setDraft] = useState('')
  const [images, setImages] = useState<AcpAttachedImage[]>([])
  const [files, setFiles] = useState<AcpAttachedFile[]>([])

  const addImages = (added: AcpAttachedImage[], unread = 0) => {
    setImages((current) => [...current, ...added].slice(0, ACP_MAX_IMAGES))
    const refused = unread + Math.max(0, images.length + added.length - ACP_MAX_IMAGES)
    if (refused > 0) onError(t('settings.acp.composer.imagesRefused', { count: refused }))
  }

  const addFiles = (added: AcpAttachedFile[]) => {
    const fresh = added.filter(({ path }) => !files.some((file) => file.path === path))
    setFiles((current) => [...current, ...fresh].slice(0, ACP_MAX_FILES))
    const refused = files.length + fresh.length - ACP_MAX_FILES
    if (refused > 0) onError(t('settings.acp.composer.filesRefused', { count: refused }))
  }

  /** Images beyond what a request takes, or that do not open, still go as files. */
  const attachPicked = async (picked: AcpPickedFile[]) => {
    const fresh = picked.filter(({ path }) => !images.some((image) => image.path === path))
    const room = canReadImages ? ACP_MAX_IMAGES - images.length : 0
    const read = (await Promise.all(fresh.map(imageFromPicked))).filter((image) => image !== null).slice(0, room)
    addImages(read)
    addFiles(
      fresh.filter(({ path }) => !read.some((image) => image.path === path)).map(({ path, name }) => ({ path, name })),
    )
  }

  const pickFiles = async (startIn: string) => {
    try {
      await attachPicked(await getElectronApi().runtime.pickAcpFiles({ startIn: startIn || undefined }))
    } catch (reason) {
      rendererLog.warn('[ACP] file dialog failed', reason)
      onError(toErrorMessage(reason))
    }
  }

  /** The webview does not say where a pasted file is, so only its content can be sent. */
  const pasteFiles = async (pasted: File[]) => {
    if (!canReadImages) return onError(t('settings.acp.composer.pasteRefused'))
    const read = (await Promise.all(pasted.map(readPromptImage))).filter((image) => image !== null)
    addImages(read, pasted.length - read.length)
  }

  const clearDraft = () => {
    setDraft('')
    setImages([])
    setFiles([])
  }

  /** A refused request comes back, unless another one is already being written. */
  const restoreRequest = (request: AcpRequest) => {
    setDraft((current) => current || request.text)
    setImages((current) => (current.length > 0 ? current : request.images))
    setFiles((current) => (current.length > 0 ? current : request.files))
  }

  /** A queued request being edited joins the draft, which may have attachments of its own. */
  const joinRequest = (request: AcpRequest) => {
    setDraft((current) => [request.text, current.trim()].filter(Boolean).join('\n\n'))
    addImages(request.images)
    addFiles(request.files)
  }

  return {
    draft,
    setDraft,
    images,
    files,
    attachPicked,
    pickFiles,
    pasteFiles,
    removeImage: (index: number) => setImages((current) => current.filter((_, position) => position !== index)),
    removeFile: (path: string) => setFiles((current) => current.filter((file) => file.path !== path)),
    clearDraft,
    restoreRequest,
    joinRequest,
  }
}
