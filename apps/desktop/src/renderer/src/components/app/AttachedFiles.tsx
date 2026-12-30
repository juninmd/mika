import { FileText, X } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { withPositionalKeys } from '../../lib/positional-keys'
import type { AppAttachmentPreview } from './app-shell.types'

const keyOf = (file: AppAttachmentPreview) => ('pdf' in file ? file.pdf : file.preview.slice(-24))

function AttachedPdf({ name, className }: { name: string; className: string }) {
  return (
    <span className={`flex items-center gap-2 rounded-lg border px-3 text-caption text-text-main ${className}`}>
      <FileText size={18} aria-hidden="true" className="shrink-0 text-info" />
      <span className="max-w-40 truncate" title={name}>
        {name}
      </span>
    </span>
  )
}

/** The files waiting in the composer, each with its remove button. */
export function ComposerAttachments({
  files,
  onRemove,
}: {
  files: AppAttachmentPreview[]
  onRemove?: (index: number) => void
}) {
  const { t } = useI18n()
  if (files.length === 0) return null
  return (
    <ul
      aria-label={t('shell.composer.attachments')}
      data-testid="composer-attachments"
      className="flex flex-wrap items-end gap-2 px-5 pt-3"
    >
      {withPositionalKeys(files, keyOf).map(({ key, item }, index) => (
        <li key={key} data-testid="composer-attachment" className="relative">
          {'pdf' in item ? (
            <AttachedPdf name={item.pdf} className="h-14 border-border-subtle bg-surface-raise" />
          ) : (
            <img
              src={item.preview}
              alt={t('shell.composer.imageAlt', { number: index + 1 })}
              className="size-14 rounded-lg border border-border-subtle object-cover"
            />
          )}
          <button
            type="button"
            data-testid="composer-remove-attachment"
            className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-border-subtle bg-popover text-text-muted transition-colors hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            aria-label={
              'pdf' in item
                ? t('shell.composer.removeFile', { name: item.pdf })
                : t('shell.composer.removeImage', { number: index + 1 })
            }
            onClick={() => onRemove?.(index)}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The files of a message already sent, in the history. */
export function SentAttachments({ files }: { files: AppAttachmentPreview[] }) {
  const { t } = useI18n()
  if (files.length === 0) return null
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
      {withPositionalKeys(files, keyOf).map(({ key, item }, index) =>
        'pdf' in item ? (
          <AttachedPdf key={key} name={item.pdf} className="h-9 border-info-rim/35" />
        ) : (
          <img
            key={key}
            src={item.preview}
            alt={t('shell.composer.imageAlt', { number: index + 1 })}
            className="max-h-28 max-w-40 rounded-lg border border-info-rim/35 object-contain"
          />
        ),
      )}
    </div>
  )
}
