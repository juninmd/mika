import { type AvatarMood, avatarMood } from '../lib/avatar-mood'
import { useConfigFlag } from './useConfigFlag'
import { useMoodState } from './useMoodState'

/** The mood her avatar wears; with the mood system off, none. */
export function useAvatarMood(): AvatarMood {
  const enabled = useConfigFlag('mood.enabled', true)
  const { mood } = useMoodState()
  return enabled ? avatarMood(mood?.label) : 'neutral'
}
