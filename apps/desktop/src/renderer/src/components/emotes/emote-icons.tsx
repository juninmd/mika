import {
  Balloon,
  Bot,
  Bubbles,
  CakeSlice,
  Cherry,
  ChevronsUp,
  Citrus,
  CloudLightning,
  Coins,
  Disc3,
  Droplets,
  Flame,
  Flower2,
  Frown,
  Gift,
  Guitar,
  Hand,
  HandFist,
  Heart,
  HeartHandshake,
  Laugh,
  type LucideIcon,
  MicVocal,
  Music2,
  Orbit,
  PaintBucket,
  PartyPopper,
  Rose,
  Snowflake,
  Spade,
  Sparkle,
  Sparkles,
  Sun,
  ThumbsUp,
  Umbrella,
  Volleyball,
  WandSparkles,
  Waves,
  Wine,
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
  snowball: Snowflake,
  pie: CakeSlice,
  'water-balloon': Droplets,
  'paint-splash': PaintBucket,
  'glass-punch': HandFist,
  'energy-blast': Sun,
  fireball: Flame,
  'card-throw': Spade,
  'confetti-cannon': Sparkles,
  'blow-kiss': HeartHandshake,
  'soap-bubbles': Bubbles,
  sparkler: Sparkle,
  'open-gift': Gift,
  balloons: Balloon,
  toast: Wine,
  'offer-rose': Rose,
  'magic-wand': WandSparkles,
  'lightning-call': CloudLightning,
  'crystal-ball': Orbit,
  juggle: Volleyball,
  'coin-flip': Coins,
  'level-up': ChevronsUp,
  sing: MicVocal,
  umbrella: Umbrella,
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
