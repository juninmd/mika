import type { Bot } from 'mineflayer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Tasks } from '../game/tasks'

/** Only what following somebody across an empty field touches. */
function field() {
  const setGoal = vi.fn()
  const walker = (id: number) => ({ entity: { id, position: { x: id, y: 64, z: 0 } } })
  const bot = {
    username: 'Mika',
    entity: { id: 1 },
    health: 20,
    food: 20,
    players: { Mika: walker(1), Dono: walker(2) } as Record<string, ReturnType<typeof walker>>,
    inventory: { items: () => [] },
    nearestEntity: () => null,
    pathfinder: { setGoal },
    stopDigging: () => undefined,
  }
  const tasks = new Tasks(bot as unknown as Bot, { ownerName: 'Dono', defends: true }, () => undefined)
  /** A new life of the owner: whoever still follows walks to it. */
  const ownerIsBack = () => {
    bot.players.Dono = walker(3)
  }
  return { tasks, setGoal, ownerIsBack }
}

describe('Tasks', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  // The owner speaks over her, or two conversations ask at once: a task that nobody can stop walks forever.
  it('leaves nothing running behind when two requests arrive at once and she is told to stop', async () => {
    const { tasks, setGoal, ownerIsBack } = field()
    void tasks.start('follow', {})
    await vi.advanceTimersByTimeAsync(1000)
    const both = Promise.allSettled([tasks.start('follow', {}), tasks.start('guard', {})])
    await vi.advanceTimersByTimeAsync(2000)
    await both
    expect(tasks.current).toBe('guard')

    const stopped = tasks.stop('the user asked')
    await vi.advanceTimersByTimeAsync(1000)
    expect(await stopped).toBe('guard')
    setGoal.mockClear()
    ownerIsBack()
    await vi.advanceTimersByTimeAsync(2000)
    expect(setGoal).not.toHaveBeenCalled()
    tasks.close()
  })

  it('lets go of the body when she leaves the world in the middle of a task', async () => {
    const { tasks, setGoal, ownerIsBack } = field()
    void tasks.start('follow', {})
    await vi.advanceTimersByTimeAsync(1000)
    expect(setGoal).toHaveBeenCalled()
    tasks.close()
    await vi.advanceTimersByTimeAsync(1000)
    setGoal.mockClear()
    ownerIsBack()
    await vi.advanceTimersByTimeAsync(5000)
    expect(setGoal).not.toHaveBeenCalled()
    expect(vi.getTimerCount(), 'no timer keeps the program alive').toBe(0)
  })
})
