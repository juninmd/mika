import { MAGIC_EMOTES } from './emote-magic'
import { PARTY_EMOTES } from './emote-party'
import { THROW_EMOTES } from './emote-throws'

/** Every emote that carries an object or an effect, by action name. */
export const EMOTES = { ...THROW_EMOTES, ...PARTY_EMOTES, ...MAGIC_EMOTES }
