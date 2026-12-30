import type { Bot } from 'mineflayer'
import { goals, Movements } from 'mineflayer-pathfinder'
import { isNatural, isWood } from '../../names'
import { PlayerError } from '../../protocol'
import { type Body, owner, ownerName, sleep, stopIfAsked, threat } from '../world'
import { eatIfNeeded } from './eat'
import { reactToDanger } from './fight'

const LEG_LIMIT_MS = 60_000
const GUARD_RANGE = 12
const FOLLOW_DISTANCE = 3

/** The way may go through earth and leaves, never through what somebody built, and leaves no blocks behind. */
export function carefulMovements(bot: Bot): Movements {
  const movements = new Movements(bot)
  movements.allow1by1towers = false
  movements.scafoldingBlocks = []
  movements.digCost = 4
  movements.exclusionAreasBreak = [(block) => (isNatural(block.name) && !isWood(block.name) ? 0 : 100)]
  return movements
}

/** Resolves on arrival; `false` when there is no way there or it takes too long. */
export async function walkTo(body: Body, goal: goals.Goal, limitMs = LEG_LIMIT_MS): Promise<boolean> {
  const { bot, signal } = body
  const until = Date.now() + limitMs
  while (Date.now() < until) {
    stopIfAsked(signal)
    const end = await leg(body, goal, until)
    if (end !== 'danger') return end === 'arrived'
    await reactToDanger(body)
  }
  bot.pathfinder.setGoal(null)
  return false
}

async function leg(body: Body, goal: goals.Goal, until: number): Promise<'arrived' | 'no_way' | 'danger'> {
  const { bot, signal } = body
  let end: 'arrived' | 'no_way' | null = null
  const walk = bot.pathfinder.goto(goal).then(
    () => {
      end = 'arrived'
    },
    () => {
      end ??= 'no_way'
    },
  )
  while (end === null) {
    if (signal.aborted || Date.now() > until || (body.defends && threat(bot, 4))) {
      bot.pathfinder.setGoal(null)
      await walk
      stopIfAsked(signal)
      return Date.now() > until ? 'no_way' : 'danger'
    }
    await sleep(100)
  }
  return end
}

export async function come(body: Body, range = 2): Promise<string> {
  const target = owner(body)
  const { x, y, z } = target.position
  const arrived = await walkTo(body, new goals.GoalNear(x, y, z, range))
  if (!arrived) throw new PlayerError('no_way', 'she found no way to the user from where she is')
  await body.bot.lookAt(target.position.offset(0, 1.6, 0))
  return 'she is next to the user'
}

export async function goTo(body: Body, args: Record<string, unknown>): Promise<string> {
  const [x, y, z] = ['x', 'y', 'z'].map((key) => (args[key] == null ? Number.NaN : Number(args[key])))
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    throw new PlayerError('invalid_args', 'goto needs x and z, and y when known')
  }
  const goal = Number.isFinite(y) ? new goals.GoalNear(x, y, z, 2) : new goals.GoalNearXZ(x, z, 2)
  const arrived = await walkTo(body, goal, LEG_LIMIT_MS * 5)
  const { x: atX, y: atY, z: atZ } = body.bot.entity.position.floored()
  if (!arrived) throw new PlayerError('no_way', `she only got as far as ${atX} ${atY} ${atZ}`)
  return `she is at ${atX} ${atY} ${atZ}`
}

/** Never ends by itself. `guard` also goes after what comes near the user. */
export async function follow(body: Body, guard: boolean): Promise<never> {
  const { bot, signal } = body
  let following: number | null = null
  owner(body)
  try {
    for (;;) {
      stopIfAsked(signal)
      const name = ownerName(bot, body.ownerName)
      const target = bot.players[name]?.entity
      if (await reactToDanger({ ...body, defends: body.defends || guard }, guard ? GUARD_RANGE : 5)) following = null
      await eatIfNeeded(bot)
      // Out of sight she waits where she is; a new life of the owner is a new entity.
      if (target && target.id !== following) {
        bot.pathfinder.setGoal(new goals.GoalFollow(target, FOLLOW_DISTANCE), true)
        following = target.id
      }
      if (!target) following = null
      await sleep(400)
    }
  } finally {
    bot.pathfinder.setGoal(null)
  }
}
