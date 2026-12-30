/** What each action holds, throws and scatters. Screen bursts live in `lib/emote-bursts.ts`. */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import { GAME_FX } from '../games/games'
import { BRAZIL_FOOD_FX } from './action-fx-brazil-food'
import { BRAZIL_LIFE_FX } from './action-fx-brazil-life'
import { CLASSIC_FX } from './action-fx-classics'
import { DAILY_CHORE_FX } from './action-fx-daily-chores'
import { DAILY_COSY_FX } from './action-fx-daily-cosy'
import { DAILY_ERRAND_FX } from './action-fx-daily-errands'
import { DAILY_MORNING_FX } from './action-fx-daily-morning'
import { DAILY_RIDE_FX } from './action-fx-daily-rides'
import { DAILY_ROUTINE_FX } from './action-fx-daily-routine'
import { DAILY_WEATHER_FX } from './action-fx-daily-weather'
import { HOLIDAY_FX } from './action-fx-holidays'
import { MAGIC_FX } from './action-fx-magic'
import { MIDNIGHT_FX } from './action-fx-midnight'
import { PARTY_FX } from './action-fx-party'
import { PLAY_FX } from './action-fx-play'
import { REVELRY_FX } from './action-fx-revelry'
import { SNACK_FX } from './action-fx-snacks'
import { STAGE_FX } from './action-fx-stage'
import { THROW_FX } from './action-fx-throws'
import type { ActionFx } from './prop-types'

export const ACTION_FX: Partial<Record<VrmBodyAction, ActionFx>> = {
  ...CLASSIC_FX,
  ...THROW_FX,
  ...PARTY_FX,
  ...MAGIC_FX,
  ...SNACK_FX,
  ...PLAY_FX,
  ...STAGE_FX,
  ...HOLIDAY_FX,
  ...REVELRY_FX,
  ...DAILY_MORNING_FX,
  ...DAILY_CHORE_FX,
  ...DAILY_COSY_FX,
  ...DAILY_ERRAND_FX,
  ...DAILY_RIDE_FX,
  ...DAILY_WEATHER_FX,
  ...DAILY_ROUTINE_FX,
  ...BRAZIL_FOOD_FX,
  ...BRAZIL_LIFE_FX,
  ...GAME_FX,
  ...MIDNIGHT_FX,
}
