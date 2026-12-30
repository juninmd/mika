import { GAME_EMOTES } from '../games/games'
import { BRAZIL_FOOD_EMOTES } from './emote-brazil-food'
import { BRAZIL_LIFE_EMOTES } from './emote-brazil-life'
import { DAILY_CHORE_EMOTES } from './emote-daily-chores'
import { DAILY_COSY_EMOTES } from './emote-daily-cosy'
import { DAILY_ERRAND_EMOTES } from './emote-daily-errands'
import { DAILY_MORNING_EMOTES } from './emote-daily-morning'
import { DAILY_RIDE_EMOTES } from './emote-daily-rides'
import { DAILY_ROUTINE_EMOTES } from './emote-daily-routine'
import { DAILY_WEATHER_EMOTES } from './emote-daily-weather'
import { HOLIDAY_EMOTES } from './emote-holidays'
import { JUNINA_EMOTES } from './emote-junina'
import { MAGIC_EMOTES } from './emote-magic'
import { MIDNIGHT_EMOTE } from './emote-midnight'
import { PARTY_EMOTES } from './emote-party'
import { PLAY_EMOTES } from './emote-play'
import { REVELRY_EMOTES } from './emote-revelry'
import { SNACK_EMOTES } from './emote-snacks'
import { SPOOKY_EMOTES } from './emote-spooky'
import { STAGE_EMOTES } from './emote-stage'
import { THROW_EMOTES } from './emote-throws'

/** Every emote that carries an object or an effect, by action name. */
export const EMOTES = {
  ...THROW_EMOTES,
  ...PARTY_EMOTES,
  ...MAGIC_EMOTES,
  ...SNACK_EMOTES,
  ...PLAY_EMOTES,
  ...STAGE_EMOTES,
  ...HOLIDAY_EMOTES,
  ...REVELRY_EMOTES,
  ...DAILY_MORNING_EMOTES,
  ...DAILY_CHORE_EMOTES,
  ...DAILY_ERRAND_EMOTES,
  ...DAILY_RIDE_EMOTES,
  ...DAILY_COSY_EMOTES,
  ...DAILY_WEATHER_EMOTES,
  ...DAILY_ROUTINE_EMOTES,
  ...BRAZIL_FOOD_EMOTES,
  ...JUNINA_EMOTES,
  ...BRAZIL_LIFE_EMOTES,
  ...SPOOKY_EMOTES,
  ...GAME_EMOTES,
  ...MIDNIGHT_EMOTE,
}
