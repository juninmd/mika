import { MAGIC_EMOTES } from './emote-magic'
import { PARTY_EMOTES } from './emote-party'
import { PLAY_EMOTES } from './emote-play'
import { SNACK_EMOTES } from './emote-snacks'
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
}
