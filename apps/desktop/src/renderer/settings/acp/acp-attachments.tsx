import type { AcpFilesDragged } from '@mika/sdk/contracts'
import { FileText, Paperclip, X } from 'lucide-react'
import { type ClipboardEvent, type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { withPositionalKeys } from '../../src/lib/positional-keys'
import { getElectronApi } from '../../src/lib/shell-api'
import { ICON_BUTTON } from './acp-styles'
import type { AcpScreen } from './use-acp-screen'

export function pasteAttachments(event: ClipboardEvent, screen: AcpScreen) {
  const files = [...event.clipboardData.files]
  const images = files.filter((file) => file.type.startsWith('image/'))
  // A copied file may bring its name or address as text, which is still worth pasting.
  if (files.length === 0 || (images.length === 0 && event.clipboardData.getData('text/plain'))) return
  event.preventDefault()
  void screen.pasteFiles(files)
}

export function AttachButton({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const label = t('settings.acp.composer.attachFiles')
  return (
    <button
      type="button"
      className={ICON_BUTTON}
      title={label}
      aria-label={label}
      onClick={() => void screen.pickFiles()}
    >
      <Paperclip size={16} aria-hidden="true" />
    </button>
  )
}

/** Covers the prompt box while files are dragged over the window; dropping anywhere attaches them. */
export function DropTarget({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const [dragging, setDragging] = useState(false)
  const follow = useEffectEvent(({ phase, files }: AcpFilesDragged) => {
    setDragging(phase === 'over')
    if (phase === 'drop' && files.length > 0) void screen.attachPicked(files)
  })
  useEffect(() => getElectronApi().runtime.onAcpFilesDragged((event) => follow(event)), [])
  if (!dragging) return null
  return (
    <div
      role="status"
      className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-accent-rim bg-popover text-sm text-text-main"
    >
      <Paperclip size={16} aria-hidden="true" />
      {t('settings.acp.composer.dropFiles')}
    </div>
  )
}

function FileChip({ name, title, children }: { name: string; title?: string; children?: ReactNode }) {
  return (
    <span
      title={title}
      className="flex max-w-60 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-caption text-text-muted"
    >
      <FileText size={14} className="shrink-0 text-text-subtle" aria-hidden="true" />
      <span className="truncate">{name}</span>
      {children}
    </span>
  )
}

export function Attachments({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  if (screen.images.length + screen.files.length === 0) return null
  return (
    <ul
      aria-label={t('settings.acp.composer.attachments')}
      className="mm-stagger flex flex-wrap items-end gap-2 px-3 pt-3"
    >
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
      {screen.files.map(({ path, name }) => (
        <li key={path}>
          <FileChip name={name} title={path}>
            <button
              type="button"
              className="shrink-0 rounded text-text-subtle hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label={t('settings.acp.composer.removeFile', { name })}
              onClick={() => screen.removeFile(path)}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </FileChip>
        </li>
      ))}
    </ul>
  )
}

/** What a request was sent with, above its text. */
export function SentAttachments({ previews = [], files = [] }: { previews?: string[]; files?: string[] }) {
  const { t } = useI18n()
  if (previews.length + files.length === 0) return null
  return (
    <div className="flex max-w-[85%] flex-wrap items-end justify-end gap-2">
      {withPositionalKeys(previews, (preview) => preview).map(({ key, item }, index) => (
        <img
          key={key}
          src={item}
          alt={t('settings.acp.composer.imageAlt', { number: index + 1 })}
          className="max-h-40 max-w-60 rounded-xl border border-border-subtle object-contain"
        />
      ))}
      {withPositionalKeys(files, (name) => name).map(({ key, item }) => (
        <FileChip key={key} name={item} />
      ))}
    </div>
  )
}
