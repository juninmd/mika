import { useEffect, useState } from 'react'
import { createPreviewPlayer, type PreviewAudioState } from './preview-audio'

/** One preview player per component; leaving the screen silences it. */
export function usePreviewAudio() {
  const [state, setState] = useState<PreviewAudioState>({ playingId: null, failed: false })
  const [player] = useState(() => createPreviewPlayer(setState))
  useEffect(() => player.attach(), [player])
  return { ...state, play: player.play, stop: player.stop }
}
