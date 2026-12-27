import { useEffect, useState } from 'react'

/** A draft left in the composer stops counting as talking to her. */
const TYPING_HOLD_MS = 6000

/** True while the person is writing to her. */
export function useTypingNow(draft: string): boolean {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    if (draft.trim() === '') {
      setTyping(false)
      return
    }
    setTyping(true)
    const timer = setTimeout(() => setTyping(false), TYPING_HOLD_MS)
    return () => clearTimeout(timer)
  }, [draft])
  return typing
}
