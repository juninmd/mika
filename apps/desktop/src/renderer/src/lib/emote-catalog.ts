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
] as const satisfies readonly {
  id: string
  titleKey: I18nKey
  emotes: readonly { id: VrmBodyAction; labelKey: I18nKey }[]
}[]

export type EmoteId = (typeof EMOTE_PAGES)[number]['emotes'][number]['id']
export type Emote = { id: EmoteId; labelKey: I18nKey }
