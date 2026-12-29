/** What each action holds, throws and scatters. Screen bursts live in `lib/emote-bursts.ts`. */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import { GAME_FX } from '../games/games'
import { BRAZIL_FOOD_FX } from './action-fx-brazil-food'
import { BRAZIL_LIFE_FX } from './action-fx-brazil-life'
import { CLASSIC_FX } from './action-fx-classics'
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
  ...BRAZIL_FOOD_FX,
  ...BRAZIL_LIFE_FX,
  ...GAME_FX,
  ...MIDNIGHT_FX,
}
