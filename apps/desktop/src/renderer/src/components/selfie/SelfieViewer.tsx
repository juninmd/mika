import { Download, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useI18n } from '../../hooks/useI18n'
import { useSelfiePhoto } from '../../hooks/useSelfiePhoto'
import { downloadBlobAs } from '../../lib/download-blob'
import { layerStyle } from '../../lib/layer-styles'
import { useSelfieStore } from '../../store/useSelfieStore'

const BUTTON =
  'flex h-9 items-center justify-center gap-2 rounded-lg border border-border-subtle bg-surface-raise px-3 text-xs font-semibold text-text-main transition-colors hover:border-border-strong hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40'

/** Not `fetch`: the content policy of the window does not let it read a data URL. */
function savePhoto(photo: string): void {
  const bytes = Uint8Array.from(atob(photo.slice(photo.indexOf(',') + 1)), (char) => char.charCodeAt(0))
  downloadBlobAs(new Blob([bytes], { type: 'image/jpeg' }), `mika-selfie-${Date.now()}.jpg`)
}

function OpenPhoto({ address, onClose }: { address: string; onClose: () => void }) {
  const { t } = useI18n()
  const photo = useSelfiePhoto(address)
  const card = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const trapFocus = useFocusTrap(card)

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    close.current?.focus()
    // Before the panel below hears it: Esc closes the photo, not the conversation it came from.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      before?.focus?.()
    }
  }, [onClose])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop is a shortcut for the mouse; Esc and the close button do the same.
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above.
    <div
      className="electron-no-drag pointer-events-auto fixed inset-0 flex items-center justify-center bg-bg-deep/70 p-4 backdrop-blur-sm"
      style={layerStyle('modal')}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-label={t('shell.selfie.alt')}
        onKeyDown={trapFocus}
        className="flex max-h-full max-w-full flex-col gap-2 rounded-2xl border border-accent-rim/40 bg-bg-surface p-2.5 shadow-2xl"
      >
        {photo ? (
          <img
            data-testid="selfie-open"
            src={photo}
            alt={t('shell.selfie.alt')}
            className="min-h-0 max-w-full rounded-xl object-contain"
          />
        ) : (
          <p className="px-6 py-10 text-center text-xs text-text-muted">
            {photo === null ? t('shell.selfie.gone') : t('shell.selfie.loading')}
          </p>
        )}
        <div className="flex shrink-0 justify-end gap-2">
          <button type="button" className={BUTTON} disabled={!photo} onClick={() => photo && savePhoto(photo)}>
            <Download className="size-3.5" aria-hidden="true" />
            {t('shell.selfie.save')}
          </button>
          <button ref={close} type="button" className={BUTTON} onClick={onClose}>
            <X className="size-3.5" aria-hidden="true" />
            {t('button.close')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The photo she sent, as large as the window allows, with a button to keep a copy. */
export function SelfieViewer() {
  const open = useSelfieStore((state) => state.open)
  const close = useSelfieStore((state) => state.close)
  return open ? <OpenPhoto key={open} address={open} onClose={close} /> : null
}
