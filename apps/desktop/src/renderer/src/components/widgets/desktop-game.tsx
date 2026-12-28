import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, Shield, Swords } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { weightStyle } from './basic-layout'
import { desktopApi, PROP } from './desktop-schema'
import { FactList } from './FactList'
import { GameMap as MapWithPlaces } from './GameMap'
import { IconButton } from './IconButton'
import { Picture } from './Picture'
import { widgetComponent } from './widget-component'
import { fieldText, listOf, textOf } from './widget-data'

/** Below this it is a drawing made of squares: grown with the squares sharp, it is still itself. */
const PIXEL_ART = 100

/** A place in a list that starts over when the list is another one. */
function useStep(list: unknown, count: number) {
  const key = JSON.stringify(list)
  const [at, setAt] = useState({ key, step: 0 })
  const step = at.key === key ? Math.min(at.step, Math.max(0, count - 1)) : 0
  return { step, go: (to: number) => setAt({ key, step: Math.min(count - 1, Math.max(0, to)) }) }
}

function GalleryPicture({ address, caption }: { address: string; caption: string }) {
  const [small, setSmall] = useState(false)
  return (
    <figure className="min-w-0 space-y-1.5">
      <div className="flex min-h-24 items-center justify-center overflow-hidden rounded-xl bg-surface-raise">
        <Picture
          address={address}
          description={caption}
          onSize={(width, height) => setSmall(Math.max(width, height) < PIXEL_ART)}
          className={small ? 'my-3 h-28 object-contain [image-rendering:pixelated]' : 'max-h-64 object-contain'}
        />
      </div>
      {caption && <figcaption className="break-words text-caption text-text-muted">{caption}</figcaption>}
    </figure>
  )
}

type GalleryProps = { images?: unknown; weight?: number }

/** Pictures of one thing, one at a time: side by side in a card none could be seen. */
const Gallery = widgetComponent(desktopApi('Gallery', { images: PROP.list }), ({ props }: { props: GalleryProps }) => {
  const { t } = useI18n()
  const images = listOf(props.images)
  const { step, go } = useStep(props.images, images.length)
  const address = fieldText(images[step], 'url')
  return (
    <div style={weightStyle(props.weight)} className="min-w-0 space-y-2">
      <GalleryPicture key={address} address={address} caption={fieldText(images[step], 'caption')} />
      {images.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <IconButton label={t('widgets.picture.previous')} onClick={() => go(step - 1)} disabled={step === 0}>
            <ChevronLeft size={15} aria-hidden="true" />
          </IconButton>
          <span aria-live="polite" className="text-caption tabular-nums text-text-muted">
            {step + 1}/{images.length}
          </span>
          <IconButton
            label={t('widgets.picture.next')}
            onClick={() => go(step + 1)}
            disabled={step === images.length - 1}
          >
            <ChevronRight size={15} aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </div>
  )
})

type GameMapProps = { image?: string; title?: string; markers?: unknown; weight?: number }

const GameMap = widgetComponent(
  desktopApi('GameMap', { image: PROP.text, markers: PROP.list }, { title: PROP.text }),
  ({ props }: { props: GameMapProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0">
      <MapWithPlaces image={textOf(props.image)} title={textOf(props.title)} markers={props.markers} />
    </div>
  ),
)

type ItemCardProps = {
  name?: string
  image?: string
  kind?: string
  description?: string
  facts?: unknown
  weight?: number
}

/** An item, an enemy, a character: what it looks like and its numbers. */
const ItemCard = widgetComponent(
  desktopApi(
    'ItemCard',
    { name: PROP.text },
    { image: PROP.text, kind: PROP.text, description: PROP.text, facts: PROP.list },
  ),
  ({ props }: { props: ItemCardProps }) => (
    <div style={weightStyle(props.weight)} className="min-w-0 space-y-2">
      <div className="flex min-w-0 items-center gap-3">
        {props.image && (
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-raise p-1.5">
            <Picture address={props.image} description={textOf(props.name)} className="max-h-full object-contain" />
          </div>
        )}
        <div className="min-w-0">
          <p className="break-words text-[15px] font-semibold text-text-main">{props.name}</p>
          {props.kind && <p className="break-words text-caption text-text-muted">{props.kind}</p>}
        </div>
      </div>
      {props.description && <p className="break-words text-[13px] text-text-main">{props.description}</p>}
      <FactList items={props.facts} />
    </div>
  ),
)

type SpoilerProps = { text?: string; label?: string; weight?: number }

/** What gives something away stays covered until asked for, to the eyes and to a screen reader. */
const Spoiler = widgetComponent(
  desktopApi('Spoiler', { text: PROP.text }, { label: PROP.text }),
  ({ props }: { props: SpoilerProps }) => {
    const { t } = useI18n()
    // Kept with its text: the next one in the same card starts covered.
    const [seen, setSeen] = useState<string | null>(null)
    const text = textOf(props.text)
    const open = seen === text
    const Glyph = open ? EyeOff : Eye
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 rounded-xl border border-warn-rim bg-warn-soft">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setSeen(open ? null : text)}
          className="flex w-full min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Glyph size={15} aria-hidden="true" className="shrink-0 text-warn" />
          <span className="min-w-0 flex-1 break-words">{props.label || t('widgets.spoiler.label')}</span>
          <span className="shrink-0 text-caption font-normal text-text-muted">
            {t(open ? 'widgets.spoiler.hide' : 'widgets.spoiler.show')}
          </span>
        </button>
        {open && <p className="break-words px-3 pb-2.5 text-[13px] text-text-main">{text}</p>}
      </div>
    )
  },
)

type WalkthroughProps = { steps?: unknown; weight?: number }

/** One step at a time: who is playing looks at it for a second and goes back to the game. */
const Walkthrough = widgetComponent(
  desktopApi('Walkthrough', { steps: PROP.list }),
  ({ props }: { props: WalkthroughProps }) => {
    const { t } = useI18n()
    const steps = listOf(props.steps)
    const { step, go } = useStep(props.steps, steps.length)
    const now = steps[step]
    const [title, image] = [fieldText(now, 'title'), fieldText(now, 'image')]
    const last = step === steps.length - 1
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 space-y-2">
        <div aria-live="polite" className="min-w-0 space-y-1.5">
          <p className="text-caption tabular-nums text-text-muted">
            {t('widgets.walkthrough.step')
              .replace('{{step}}', String(step + 1))
              .replace('{{count}}', String(steps.length))}
          </p>
          {title && <p className="break-words text-[13px] font-semibold text-text-main">{title}</p>}
          {image && <Picture key={image} address={image} description={title} className="max-h-48 rounded-lg" />}
          <p className="break-words text-[13px] text-text-main">
            {fieldText(now, 'text') || (title ? '' : textOf(now))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconButton label={t('widgets.walkthrough.previous')} onClick={() => go(step - 1)} disabled={step === 0}>
            <ChevronLeft size={15} aria-hidden="true" />
          </IconButton>
          <div aria-hidden="true" className="flex min-w-0 flex-1 gap-1">
            {steps.map((_, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: a step is its position
                key={index}
                className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-accent' : 'bg-border-strong'}`}
              />
            ))}
          </div>
          <IconButton label={t('widgets.walkthrough.next')} onClick={() => go(step + 1)} disabled={last}>
            {last ? <Check size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </IconButton>
        </div>
      </div>
    )
  },
)

type MatchupProps = { weak?: unknown; resists?: unknown; weight?: number }

const SIDES = {
  weak: { icon: Swords, label: 'widgets.matchup.weak', chip: 'border-ok-rim bg-ok-soft', ink: 'text-ok' },
  resists: {
    icon: Shield,
    label: 'widgets.matchup.resists',
    chip: 'border-danger-rim bg-danger-soft',
    ink: 'text-danger',
  },
} as const

/** What hurts an enemy and what does not. */
const Matchup = widgetComponent(
  desktopApi('Matchup', {}, { weak: PROP.list, resists: PROP.list }),
  ({ props }: { props: MatchupProps }) => {
    const { t } = useI18n()
    return (
      <div style={weightStyle(props.weight)} className="min-w-0 space-y-2">
        {(['weak', 'resists'] as const).map((side) => {
          const { icon: Glyph, label, chip, ink } = SIDES[side]
          const traits = listOf(props[side]).map(textOf)
          if (traits.length === 0) return null
          return (
            <div key={side} className="min-w-0">
              <p className={`flex items-center gap-1.5 text-caption font-medium ${ink}`}>
                <Glyph size={13} aria-hidden="true" />
                {t(label)}
              </p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {traits.map((trait) => (
                  <li key={trait} className={`rounded-full border px-2.5 py-0.5 text-[13px] text-text-main ${chip}`}>
                    {trait}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    )
  },
)

export const GAME_COMPONENTS = [Gallery, GameMap, ItemCard, Spoiler, Walkthrough, Matchup]
