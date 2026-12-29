import { describe, expect, it } from 'vitest'
import { type Stroll, VrmWalk } from '../vrm-walk'

const FRAME = 1 / 60
const AWAY: Stroll = { x: 0.4, z: -0.6, turn: Math.PI * 1.5, spin: 0 }

describe('andar durante uma animação', () => {
  it('interrompida longe do lugar, ela volta sem salto e pelo giro mais curto', () => {
    const walk = new VrmWalk()
    for (let i = 0; i < 90; i++) walk.advance(FRAME, 1, AWAY)
    let previous = { ...walk.now }
    // Three quarters of a turn away, home is a quarter ahead: the way back must not unwind the other three.
    walk.advance(FRAME, 1, null)
    expect(Math.abs(walk.now.turn)).toBeLessThanOrEqual(Math.PI / 2 + 1e-6)
    previous.turn -= Math.PI * 2
    for (let i = 0; i < 90; i++) {
      const now = walk.advance(FRAME, 1, null)
      expect(Math.hypot(now.x - previous.x, now.z - previous.z)).toBeLessThan(0.03)
      expect(Math.abs(now.turn - previous.turn)).toBeLessThan(0.06)
      previous = { ...now }
    }
    expect(walk.now).toEqual({ x: 0, z: 0, turn: 0, spin: 0, lift: 0 })
  })
})
