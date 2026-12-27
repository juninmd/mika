import { expect, it, vi } from 'vitest'
import { enterPhase, updateConversation } from '../live2d-animator-conversation'
import { updateIdleMotions } from '../live2d-animator-idle'
import { updateFocus } from '../live2d-animator-motion'
import { createAnimatorState } from '../live2d-animator-state'

// Random idle reactions (evil laugh, yawn, a dance) used to play over the person who was talking.
it('while the person talks she tilts her head and nods, and no random idle motion plays', () => {
  const s = createAnimatorState()
  const react = vi.fn()
  const hooks = { react, shrug: react, playAnyAction: react }
  enterPhase(s, 'listening', 'statement')
  let nods = 0
  for (let t = 0; t < 60; t += 0.05) {
    s.nodTimer = 0
    updateFocus(s, 0.05)
    updateConversation(s, 0.05)
    updateIdleMotions(s, hooks, 0.05)
    if (s.nodTimer > 0) nods++
  }
  expect(react).not.toHaveBeenCalled()
  expect(s.idleTimer).toBe(0)
  expect(nods).toBeGreaterThan(8)
  updateFocus(s, 0.05)
  const straight = s.headZ.target
  updateConversation(s, 0.05)
  expect(s.headZ.target).toBeGreaterThan(straight)
})
