import type { VTuberExpression } from '@mika/sdk/contracts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type SpeechTone, speechTone } from '../lib/conversation'
import { ReplyPerformance } from '../lib/reply-performance'
import { useConfigFlag } from './useConfigFlag'

/** Below the 0.5 that moves the body (`VrmAvatar.setExpression`): the face comes back, the gesture is not repeated. */
const FACE_ONLY = 0.49

export interface SpokenSentence {
  text?: string
  cue?: string | null
}

type Params = {
  setFace: (expression: VTuberExpression, intensity?: number) => void
  poseCue: (expression: VTuberExpression, intensity: number) => void
  voicePlaying: boolean
}

/** Her reply on stage: each sentence's pose with its audio, and one owner for when her face goes back to neutral. */
export function useReplyPerformance({ setFace, poseCue, voicePlaying }: Params) {
  const ttsEnabled = useConfigFlag('voice.ttsEnabled', true)
  const autoSpeak = useConfigFlag('voice.autoSpeak', true)
  const voicedRef = useRef(true)
  voicedRef.current = ttsEnabled && autoSpeak
  const [tone, setTone] = useState<SpeechTone>('statement')

  const reply = useMemo(() => {
    const performance: ReplyPerformance = new ReplyPerformance(
      {
        pose: ({ expression, intensity }) => poseCue(expression, intensity),
        relax: () => setFace(performance.resting ?? 'neutral'),
      },
      () => voicedRef.current,
    )
    return performance
  }, [poseCue, setFace])
  useEffect(() => () => reply.drop(), [reply])

  useEffect(() => {
    if (!voicePlaying) reply.hush()
  }, [voicePlaying, reply])

  const onSentence = useCallback(
    ({ text, cue }: SpokenSentence) => {
      setTone(speechTone(text))
      reply.speak(cue ?? undefined)
    },
    [reply],
  )

  /** For every passing reaction (a click, an agent, a tool): its "back to neutral" is back to the reply. */
  const setExpression = useCallback(
    (expression: VTuberExpression, intensity?: number) => {
      const resting = expression === 'neutral' ? reply.resting : null
      if (resting) setFace(resting, FACE_ONLY)
      else setFace(expression, intensity)
    },
    [reply, setFace],
  )

  return { reply, setExpression, onSentence, tone }
}
