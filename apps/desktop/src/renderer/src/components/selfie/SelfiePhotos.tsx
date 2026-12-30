import { ImageOff } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { useSelfiePhoto } from '../../hooks/useSelfiePhoto'
import { useSelfieStore } from '../../store/useSelfieStore'

/** `small`: beside her words on the desktop. `large`: in the conversation, where there is room. */
type Size = 'small' | 'large'

const WIDTH = { small: 'w-24', large: 'w-44' } as const

function SelfiePhoto({ address, size }: { address: string; size: Size }) {
  const { t } = useI18n()
  const photo = useSelfiePhoto(address)
  if (photo === null) {
    return (
      <p className="flex items-center gap-1.5 text-micro text-text-muted">
        <ImageOff className="size-3.5 shrink-0" aria-hidden="true" />
        {t('shell.selfie.gone')}
      </p>
    )
  }
  // The frame has the size of the photo from the start: nothing jumps when it arrives.
  return (
    <button
      type="button"
      data-testid="selfie-photo"
      aria-label={t('shell.selfie.open')}
      title={t('shell.selfie.open')}
      onClick={() => useSelfieStore.getState().show(address)}
      className={`${WIDTH[size]} aspect-[3/4] shrink-0 overflow-hidden rounded-xl border border-accent-rim/40 bg-surface-sunken shadow-sm transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
    >
      {photo && <img src={photo} alt={t('shell.selfie.alt')} draggable={false} className="size-full object-cover" />}
    </button>
  )
}

/** The photos she sent with a reply. */
export function SelfiePhotos({ addresses, size }: { addresses: readonly string[] | undefined; size: Size }) {
  if (!addresses?.length) return null
  return (
    <div className="my-1.5 flex flex-wrap gap-1.5">
      {addresses.map((address) => (
        <SelfiePhoto key={address} address={address} size={size} />
      ))}
    </div>
  )
}
