import { useCallback } from 'react'
import { saveConfigFlag, useConfigFlag } from './useConfigFlag'

const CHAT_BUBBLES_PATH = 'app.chatBubbles'

/** Whether her conversation bubbles are drawn; the dock, the context menu and Settings flip the same key. */
export function useChatBubbles(): { bubblesOn: boolean; toggleBubbles: () => void } {
  const bubblesOn = useConfigFlag(CHAT_BUBBLES_PATH, true)
  const toggleBubbles = useCallback(() => saveConfigFlag(CHAT_BUBBLES_PATH, !bubblesOn), [bubblesOn])
  return { bubblesOn, toggleBubbles }
}
