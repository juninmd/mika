import { Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { AVATAR_MOODS, type AvatarMood, MOOD_SHIFT_AFTER_SEC } from '../../../lib/avatar-mood'
import { VrmActionClock } from '../vrm-action-clock'
import { EYES_BUSY_THRESHOLD } from '../vrm-blink'
import { VrmBodyDriver } from '../vrm-body-driver'
import { IDLE_MOTION_MAX_INTERVAL_SEC, VrmIdleScheduler } from '../vrm-idle'
import { VrmIdleStateLayer } from '../vrm-idle-states'
import { MOOD_MANNERS } from '../vrm-mood'
import { load } from './vrm-in-node'

const FRAME = 1 / 30
const FREE = { busy: false, enabled: true }

const whims = (mood: AvatarMood) => {
  const scheduler = new VrmIdleScheduler(Math.random, () => 12)
  scheduler.setMood(mood)
  const seen = Array.from({ length: 300 }, () => scheduler.tick(IDLE_MOTION_MAX_INTERVAL_SEC * 2, FREE))
  return new Set(seen.filter((action) => action !== null))
}

const heldPoses = (mood: AvatarMood) => {
  const layer = new VrmIdleStateLayer()
  layer.setMood(mood, false)
  const seen: string[] = []
  for (let i = 0, last = ''; i < 30_000; i++) {
    layer.advance(0.1, FREE, 12)
    const now = layer.current ?? ''
    if (now && now !== last) seen.push(now)
    last = now
  }
  return seen
}

describe('what she does by herself follows her mood', () => {
  it('sad, she never dances, gloats or hums', () => {
    for (const cheerful of ['groove', 'bounce', 'smug', 'butterfly']) expect(whims('sad')).not.toContain(cheerful)
    expect(heldPoses('sad')).not.toContain('humming-sway')
  })

  it('excited, she never sighs or yawns out of nowhere', () => {
    for (const gloomy of ['sigh', 'yawn', 'slump', 'pout']) expect(whims('excited')).not.toContain(gloomy)
  })

  it('tense, she crosses her arms more often than when happy', () => {
    const share = (mood: AvatarMood) => {
      const seen = heldPoses(mood)
      return seen.filter((pose) => pose === 'arms-crossed').length / seen.length
    }
    expect(share('tense')).toBeGreaterThan(share('happy') * 1.5)
  })
})

it('no resting face closes her eyes for minutes', () => {
  for (const mood of AVATAR_MOODS) {
    const { face, lids = 0 } = MOOD_MANNERS[mood]
    expect(lids).toBeLessThan(EYES_BUSY_THRESHOLD)
    if (face && ['happy', 'relaxed'].includes(face[0])) expect(face[1]).toBeLessThan(EYES_BUSY_THRESHOLD)
  }
})

describe('the turn into a mood on the real body', async () => {
  const { vrm } = await load('mika/mika.vrm')
  if (!vrm) throw new Error('no VRM')

  const onStage = () => {
    const body = new VrmBodyDriver(new Scene())
    body.attach(vrm)
    const clock = new VrmActionClock()
    let elapsed = 0
    const played: string[] = []
    return {
      body,
      played,
      run(seconds: number, speaking = false) {
        for (let left = seconds; left > 0; left -= FRAME) {
          elapsed += FRAME
          const before = clock.name
          body.update(vrm, FRAME, elapsed, clock, speaking)
          if (clock.name !== before) played.push(clock.name)
        }
        return vrm.humanoid.getNormalizedBoneNode('head')?.rotation.x ?? 0
      },
    }
  }

  it('waits for the end of the conversation and shows only once', () => {
    const { body, played, run } = onStage()
    body.setConversation('speaking')
    body.setMood('sad')
    run(6, true)
    expect(played).toEqual([])
    body.setConversation('idle')
    run(MOOD_SHIFT_AFTER_SEC + 0.5)
    expect(played).toEqual(['slump'])
    body.setMood('sad')
    run(8)
    expect(played.filter((name) => name === 'slump')).toHaveLength(1)
  })

  it('no other idea of hers goes in front of the turn', () => {
    for (let i = 0; i < 8; i++) {
      const { body, run } = onStage()
      const played: string[] = []
      const play = body.play.bind(body)
      body.play = (action) => {
        played.push(action)
        play(action)
      }
      run(2.5)
      played.length = 0
      body.setMood('sad')
      run(12)
      expect(played[0]).toBe('slump')
    }
  })

  it('a mood nobody could see turning is not replayed minutes later', () => {
    const { body, played, run } = onStage()
    body.setConversation('speaking')
    body.setMood('tense')
    run(60, true)
    body.setConversation('idle')
    run(MOOD_SHIFT_AFTER_SEC + 0.5)
    expect(played).not.toContain('pout')
  })

  it('sad, her head hangs lower than when excited, even while she listens', () => {
    const listening = (mood: AvatarMood) => {
      const { body, run } = onStage()
      body.setConversation('listening')
      body.setMood(mood)
      run(4)
      let sum = 0
      for (let i = 0; i < 200; i++) sum += run(FRAME)
      return sum / 200
    }
    expect(listening('sad') - listening('excited')).toBeGreaterThan(0.08)
  })
})
