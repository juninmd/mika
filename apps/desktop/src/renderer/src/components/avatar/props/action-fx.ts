/** What each action holds, throws and scatters. Screen bursts live in `lib/emote-bursts.ts`. */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import { CLASSIC_FX } from './action-fx-classics'
import { MAGIC_FX } from './action-fx-magic'
import { PARTY_FX } from './action-fx-party'
import { THROW_FX } from './action-fx-throws'
import type { ActionFx } from './prop-types'

export const ACTION_FX: Partial<Record<VrmBodyAction, ActionFx>> = {
  ...CLASSIC_FX,
  ...THROW_FX,
  ...PARTY_FX,
  ...MAGIC_FX,
}
