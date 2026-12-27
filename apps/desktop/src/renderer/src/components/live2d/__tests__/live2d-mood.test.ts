import { expect, it, vi } from 'vitest'
import { MOOD_SHIFT_AFTER_SEC } from '../../../lib/avatar-mood'
import { updateIdleMotions } from '../live2d-animator-idle'
import { Live2DMood } from '../live2d-animator-mood'
import { updateFocus } from '../live2d-animator-motion'
import { createAnimatorState } from '../live2d-animator-state'

it('sad: one slump when the conversation ends, head down after it, and no random laugh', () => {
  const s = createAnimatorState()
  const mood = new Live2DMood()
  const react = vi.fn()
  const hooks = { react, shrug: react, playAnyAction: react, moodReaction: (rand: number) => mood.idleReaction(rand) }
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) {
      updateFocus(s, 0.05)
      mood.update(s, react, 0.05)
      updateIdleMotions(s, hooks, 0.05)
    }
  }
  s.hasFocus = true
  s.isSpeaking = true
  s.phase = 'speaking'
  mood.set(s, 'sad')
  run(5)
  expect(react).not.toHaveBeenCalled()
  s.isSpeaking = false
  s.phase = 'idle'
  s.nextIdleTime = MOOD_SHIFT_AFTER_SEC + 2
  run(MOOD_SHIFT_AFTER_SEC + 0.5)
  expect(react.mock.calls).toEqual([['slump']])
  expect(s.headY.target).toBeLessThan(0)
  run(200)
  const later = new Set(react.mock.calls.map(([name]) => name))
  expect([...later].every((name) => ['slump', 'sigh', 'thinking'].includes(name))).toBe(true)
  expect(later.size).toBeGreaterThan(1)
})
