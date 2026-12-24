import {
  Bot,
  Cherry,
  Citrus,
  Disc3,
  Flower2,
  Frown,
  Guitar,
  Hand,
  Heart,
  Laugh,
  type LucideIcon,
  Music2,
  PartyPopper,
  ThumbsUp,
  Waves,
  Zap,
} from 'lucide-react'
import type { EmoteId } from '../../lib/emote-catalog'

const EMOTE_ICONS: Record<Exclude<EmoteId, 'six-seven'>, LucideIcon> = {
  floss: Waves,
  dab: Zap,
  robot: Bot,
  disco: Disc3,
  'air-guitar': Guitar,
  groove: Music2,
  'orange-justice': Citrus,
  wave: Hand,
  heart: Heart,
  laugh: Laugh,
  'thumbs-up': ThumbsUp,
  tada: PartyPopper,
  facepalm: Frown,
  'throw-tomato': Cherry,
  senbonzakura: Flower2,
}

export function EmoteIcon({ id }: { id: EmoteId }) {
  // The meme is the number itself: the two digits sit at different heights, like the hands.
  if (id === 'six-seven') {
    return (
      <span aria-hidden="true" className="flex h-7 items-center font-black text-2xl leading-none tabular-nums">
        <span className="-translate-y-1">6</span>
        <span className="translate-y-1">7</span>
      </span>
    )
  }
  const Icon = EMOTE_ICONS[id]
  return <Icon size={26} aria-hidden="true" />
}
