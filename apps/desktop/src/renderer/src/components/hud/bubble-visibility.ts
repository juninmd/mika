import type { AppStatus } from '../app/app-shell.types'
import type { HudPolicy } from './hud-policy'

type BubbleInputs = {
  /** `app.chatBubbles`: the user's own show/hide choice. */
  bubblesOn: boolean
  /** A reply is up and its reading time has not run out. */
  bubbleVisible: boolean
  status: AppStatus
  toolRunning: boolean
  density: HudPolicy['density']
}

/** What fills the bubble slot beside her: her words (`speech`) or the step trace while she works (`trace`). */
export function bubbleVisibility(v: BubbleInputs): { speech: boolean; trace: boolean } {
  // A failed turn shows even with bubbles off: the retry button lives in the bubble.
  const speech = (v.bubblesOn && v.bubbleVisible) || v.status === 'error'
  const working = (v.status === 'thinking' && !v.bubbleVisible) || v.toolRunning
  // The step trace is telemetry: it only exists where the window owns its pixels (semi/solid).
  return { speech, trace: v.bubblesOn && v.density !== 'minimal' && working }
}
