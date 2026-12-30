import type {
  AcpFilesDragged,
  AcpPickedFile,
  ChatAttachment,
  ChatImageAttachment,
  ChatPdfAttachment,
} from '@mika/sdk/contracts'
import { CHAT_MAX_ATTACHMENTS, CHAT_MAX_PDF_BYTES, CHAT_PDF_MIME_TYPE } from '@mika/sdk/contracts'
import { type ClipboardEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { imageFromPicked, readAs, readPromptImage } from '../../settings/acp/prompt-attachments'
import type { AppAttachmentPreview } from '../components/app/app-shell.types'
import { getElectronApi } from '../lib/shell-api'
import { useUIStore } from '../store/useUIStore'
import { useI18n } from './useI18n'

type ComposerFile = { path?: string; attachment: ChatAttachment; preview: AppAttachmentPreview }

const imageFile = (image: Omit<ChatImageAttachment, 'type'> & { preview: string }, path?: string): ComposerFile => ({
  path,
  attachment: { type: 'image', mimeType: image.mimeType, data: image.data },
  preview: { mimeType: image.mimeType, preview: image.preview },
})

const pdfFile = (pdf: Omit<ChatPdfAttachment, 'type'>): ComposerFile => ({
  path: pdf.path,
  attachment: { type: 'pdf', ...pdf },
  preview: { pdf: pdf.name },
})

/** Null for a file that the chat does not take. */
async function fromPicked(file: AcpPickedFile): Promise<ComposerFile | null> {
  if (/\.pdf$/i.test(file.name)) return pdfFile({ name: file.name, path: file.path })
  const image = await imageFromPicked(file)
  return image && imageFile(image, file.path)
}

async function fromPasted(file: File): Promise<ComposerFile | null> {
  if (file.type !== CHAT_PDF_MIME_TYPE) {
    const image = await readPromptImage(file)
    return image && imageFile(image)
  }
  if (file.size === 0 || file.size > CHAT_MAX_PDF_BYTES) return null
  const url = await readAs(file).catch(() => '')
  return url ? pdfFile({ name: file.name, data: url.slice(url.indexOf(',') + 1) }) : null
}

/** The images and PDFs waiting in the composer: picked, dropped on the window or pasted. */
export function useComposerAttachments() {
  const { t } = useI18n()
  const [files, setFiles] = useState<ComposerFile[]>([])
  const [dragging, setDragging] = useState(false)
  // Reading a file is async: two drops in a row must both see what the other one added.
  const filesRef = useRef<ComposerFile[]>([])

  const replace = useCallback((next: ComposerFile[]) => {
    filesRef.current = next
    setFiles(next)
  }, [])

  const add = useCallback(
    (read: Array<ComposerFile | null>) => {
      const current = filesRef.current
      const taken = read.filter((file) => file !== null)
      const fresh = taken.filter(({ path }) => !path || !current.some((existing) => existing.path === path))
      const fits = fresh.slice(0, Math.max(0, CHAT_MAX_ATTACHMENTS - current.length))
      replace([...current, ...fits])
      const count = read.length - taken.length + (fresh.length - fits.length)
      if (count > 0) useUIStore.getState().addNotification('warning', t('shell.composer.imagesRefused', { count }))
    },
    [replace, t],
  )

  const attachPicked = useCallback(
    async (picked: AcpPickedFile[]) => add(await Promise.all(picked.map(fromPicked))),
    [add],
  )

  const pick = useCallback(async () => {
    try {
      await attachPicked(await getElectronApi().runtime.pickAcpFiles({}))
    } catch {
      useUIStore.getState().addNotification('error', t('shell.composer.attachFailed'))
    }
  }, [attachPicked, t])

  const paste = useCallback(
    (event: ClipboardEvent<HTMLFormElement>) => {
      const pasted = [...event.clipboardData.files]
      // Text copied from a page may bring a file nobody asked for: only what the chat takes stops the paste.
      if (!pasted.some(({ type }) => type.startsWith('image/') || type === CHAT_PDF_MIME_TYPE)) return
      event.preventDefault()
      void Promise.all(pasted.map(fromPasted)).then(add)
    },
    [add],
  )

  const followDrop = useEffectEvent(({ phase, files: dropped }: AcpFilesDragged) => {
    setDragging(phase === 'over')
    if (phase === 'drop' && dropped.length > 0) void attachPicked(dropped)
  })
  useEffect(() => getElectronApi().runtime.onAcpFilesDragged((event) => followDrop(event)), [])

  const remove = useCallback(
    (index: number) => replace(filesRef.current.filter((_, position) => position !== index)),
    [replace],
  )

  /** Hands the files over to the message being sent and empties the composer. */
  const take = useCallback(() => {
    const taken = filesRef.current
    replace([])
    return { attachments: taken.map((file) => file.attachment), previews: taken.map((file) => file.preview) }
  }, [replace])

  return { files, filesRef, dragging, pick, paste, remove, take }
}
