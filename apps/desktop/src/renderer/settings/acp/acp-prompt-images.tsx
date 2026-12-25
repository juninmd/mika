import { ACP_IMAGE_TYPES } from '@mika/sdk/contracts'
import { ImagePlus, X } from 'lucide-react'
import { type ClipboardEvent, useRef } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { withPositionalKeys } from '../../src/lib/positional-keys'
import { ICON_BUTTON } from './acp-styles'
import type { AcpScreen } from './use-acp-screen'

export function pasteImages(event: ClipboardEvent, addImages: (files: File[]) => Promise<void>) {
  const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
  if (files.length === 0) return
  event.preventDefault()
  void addImages(files)
}

export function AttachImageButton({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const picker = useRef<HTMLInputElement>(null)
  const label = t('settings.acp.composer.attachImage')
  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={ACP_IMAGE_TYPES.join(',')}
        aria-label={label}
        onChange={(event) => {
          void screen.addImages([...(event.target.files ?? [])])
          // The same file can be picked again after being removed.
          event.target.value = ''
        }}
      />
      <button
        type="button"
        className={ICON_BUTTON}
        title={label}
        aria-label={label}
        onClick={() => picker.current?.click()}
      >
        <ImagePlus size={16} aria-hidden="true" />
      </button>
    </>
  )
}

export function AttachedImages({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  if (screen.images.length === 0) return null
  return (
    <ul aria-label={t('settings.acp.composer.attachedImages')} className="flex flex-wrap gap-2 px-3 pt-3">
      {withPositionalKeys(screen.images, (image) => image.preview).map(({ key, item }, index) => (
        <li key={key} className="relative">
          <img
            src={item.preview}
            alt={t('settings.acp.composer.imageAlt', { number: index + 1 })}
            className="size-16 rounded-lg border border-border-subtle object-cover"
          />
          <button
            type="button"
            className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-border-subtle bg-popover text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            aria-label={t('settings.acp.composer.removeImage', { number: index + 1 })}
            onClick={() => screen.removeImage(index)}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Thumbnails above the request they were sent with. */
export function SentImages({ previews = [] }: { previews?: string[] }) {
  const { t } = useI18n()
  if (previews.length === 0) return null
  return (
    <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
      {withPositionalKeys(previews, (preview) => preview).map(({ key, item }, index) => (
        <img
          key={key}
          src={item}
          alt={t('settings.acp.composer.imageAlt', { number: index + 1 })}
          className="max-h-40 max-w-60 rounded-xl border border-border-subtle object-contain"
        />
      ))}
    </div>
  )
}
