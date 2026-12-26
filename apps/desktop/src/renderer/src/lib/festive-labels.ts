import type { TranslationDict } from '@mika/sdk/i18n'
import type { FestiveDate } from './festive-calendar'

type Labels = Record<FestiveDate, keyof TranslationDict>

export const FESTIVE_LABELS = {
  christmas: 'settings.character.field.festiveLook.option.christmas',
  'new-year': 'settings.character.field.festiveLook.option.newYear',
  carnival: 'settings.character.field.festiveLook.option.carnival',
  easter: 'settings.character.field.festiveLook.option.easter',
  'geek-pride': 'settings.character.field.festiveLook.option.geekPride',
  valentines: 'settings.character.field.festiveLook.option.valentines',
  'festa-junina': 'settings.character.field.festiveLook.option.festaJunina',
  halloween: 'settings.character.field.festiveLook.option.halloween',
} as const satisfies Labels

export const FESTIVE_GREETINGS = {
  christmas: 'shell.festive.greeting.christmas',
  'new-year': 'shell.festive.greeting.newYear',
  carnival: 'shell.festive.greeting.carnival',
  easter: 'shell.festive.greeting.easter',
  'geek-pride': 'shell.festive.greeting.geekPride',
  valentines: 'shell.festive.greeting.valentines',
  'festa-junina': 'shell.festive.greeting.festaJunina',
  halloween: 'shell.festive.greeting.halloween',
} as const satisfies Labels
