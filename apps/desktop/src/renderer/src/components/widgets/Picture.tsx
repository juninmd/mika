import { useI18n } from '../../hooks/useI18n'
import { usePicture } from './use-picture'

type PictureProps = {
  address: string
  description: string
  className?: string
  /** Small drawings of old games turn into a blur when they grow. */
  onSize?: (width: number, height: number) => void
}

/** A picture of a card, or in its place the words that describe it. */
export function Picture({ address, description, className = '', onSize }: PictureProps) {
  const { t } = useI18n()
  const picture = usePicture(address)
  if (picture.state === 'loading')
    return (
      <div
        role="status"
        aria-label={t('widgets.picture.loading')}
        className={`min-h-24 w-full animate-pulse rounded-lg bg-surface-raise motion-reduce:animate-none ${className}`}
      />
    )
  if (picture.state === 'missing')
    return <p className="text-caption text-text-muted">{description || t('widgets.imageBlocked')}</p>
  return (
    <img
      src={picture.src}
      alt={description}
      draggable={false}
      onLoad={({ currentTarget: image }) => onSize?.(image.naturalWidth, image.naturalHeight)}
      className={className}
    />
  )
}
