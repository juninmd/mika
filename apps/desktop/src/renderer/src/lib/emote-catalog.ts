import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { TranslationDict } from '@mika/sdk/i18n'

type I18nKey = keyof TranslationDict

/** The wheel, page by page, clockwise from the top. Eight per page: one for each number key. */
export const EMOTE_PAGES = [
  {
    id: 'dances',
    titleKey: 'shell.emotes.page.dances',
    emotes: [
      { id: 'six-seven', labelKey: 'shell.emotes.sixSeven' },
      { id: 'floss', labelKey: 'shell.emotes.floss' },
      { id: 'dab', labelKey: 'shell.emotes.dab' },
      { id: 'robot', labelKey: 'shell.emotes.robot' },
      { id: 'disco', labelKey: 'shell.emotes.disco' },
      { id: 'air-guitar', labelKey: 'shell.emotes.airGuitar' },
      { id: 'groove', labelKey: 'shell.emotes.groove' },
      { id: 'orange-justice', labelKey: 'shell.emotes.orange' },
    ],
  },
  {
    id: 'gestures',
    titleKey: 'shell.emotes.page.gestures',
    emotes: [
      { id: 'wave', labelKey: 'shell.emotes.wave' },
      { id: 'heart', labelKey: 'shell.emotes.heart' },
      { id: 'laugh', labelKey: 'shell.emotes.laugh' },
      { id: 'thumbs-up', labelKey: 'shell.emotes.thumbsUp' },
      { id: 'tada', labelKey: 'shell.emotes.tada' },
      { id: 'facepalm', labelKey: 'shell.emotes.facepalm' },
      { id: 'throw-tomato', labelKey: 'shell.emotes.tomato' },
      { id: 'senbonzakura', labelKey: 'shell.emotes.senbonzakura' },
    ],
  },
  {
    id: 'throws',
    titleKey: 'shell.emotes.page.throws',
    emotes: [
      { id: 'snowball', labelKey: 'shell.emotes.snowball' },
      { id: 'pie', labelKey: 'shell.emotes.pie' },
      { id: 'water-balloon', labelKey: 'shell.emotes.waterBalloon' },
      { id: 'paint-splash', labelKey: 'shell.emotes.paint' },
      { id: 'glass-punch', labelKey: 'shell.emotes.punch' },
      { id: 'energy-blast', labelKey: 'shell.emotes.energy' },
      { id: 'fireball', labelKey: 'shell.emotes.fireball' },
      { id: 'card-throw', labelKey: 'shell.emotes.cards' },
    ],
  },
  {
    id: 'party',
    titleKey: 'shell.emotes.page.party',
    emotes: [
      { id: 'confetti-cannon', labelKey: 'shell.emotes.confetti' },
      { id: 'blow-kiss', labelKey: 'shell.emotes.kiss' },
      { id: 'soap-bubbles', labelKey: 'shell.emotes.bubbles' },
      { id: 'sparkler', labelKey: 'shell.emotes.sparkler' },
      { id: 'open-gift', labelKey: 'shell.emotes.gift' },
      { id: 'balloons', labelKey: 'shell.emotes.balloons' },
      { id: 'toast', labelKey: 'shell.emotes.toast' },
      { id: 'offer-rose', labelKey: 'shell.emotes.rose' },
    ],
  },
  {
    id: 'magic',
    titleKey: 'shell.emotes.page.magic',
    emotes: [
      { id: 'magic-wand', labelKey: 'shell.emotes.wand' },
      { id: 'lightning-call', labelKey: 'shell.emotes.lightning' },
      { id: 'crystal-ball', labelKey: 'shell.emotes.crystal' },
      { id: 'juggle', labelKey: 'shell.emotes.juggle' },
      { id: 'coin-flip', labelKey: 'shell.emotes.coin' },
      { id: 'level-up', labelKey: 'shell.emotes.levelUp' },
      { id: 'sing', labelKey: 'shell.emotes.sing' },
      { id: 'umbrella', labelKey: 'shell.emotes.umbrella' },
    ],
  },
] as const satisfies readonly {
  id: string
  titleKey: I18nKey
  emotes: readonly { id: VrmBodyAction; labelKey: I18nKey }[]
}[]

export type EmoteId = (typeof EMOTE_PAGES)[number]['emotes'][number]['id']
export type Emote = { id: EmoteId; labelKey: I18nKey }
