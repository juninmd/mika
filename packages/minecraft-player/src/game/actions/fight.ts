import type { Bot } from 'mineflayer'
import { goals } from 'mineflayer-pathfinder'
import { normalizeName } from '../../names'
import { PlayerError } from '../../protocol'
import { type Body, type Entity, isHostile, LOW_HEALTH, leaveAlone, sleep, stopIfAsked, threat } from '../world'

const REACH = 3.2
const GIVE_UP_AT = 28
const FIGHT_LIMIT_MS = 45_000
const NO_PROGRESS_MS = 5000
const RETREAT_MS = 4000
const SEARCH_RANGE = 32
const TIERS = ['netherite', 'diamond', 'iron', 'copper', 'stone', 'golden', 'wooden']

async function holdWeapon(bot: Bot): Promise<number> {
  const rank = (name: string) => TIERS.findIndex((tier) => name.startsWith(tier))
  const find = (kind: string) =>
    bot.inventory
      .items()
      .filter((item) => item.name.endsWith(kind))
      .sort((a, b) => rank(a.name) - rank(b.name))[0]
  const sword = find('_sword')
  const weapon = sword ?? find('_axe')
  if (weapon && bot.heldItem?.type !== weapon.type) await bot.equip(weapon, 'hand')
  // Before this the hit is a weak one.
  return sword ? 650 : weapon ? 1250 : 500
}

export async function backAway(bot: Bot, from: Entity): Promise<void> {
  bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalFollow(from, 16)), true)
  await sleep(RETREAT_MS)
  bot.pathfinder.setGoal(null)
}

/** `won`: the target is gone. `retreated`: it was her or the mob, and she came back. */
export async function fight(body: Body, target: Entity): Promise<'won' | 'retreated' | 'lost_sight'> {
  const { bot, signal } = body
  const cooldown = await holdWeapon(bot)
  const until = Date.now() + FIGHT_LIMIT_MS
  let hitAt = 0
  let nearest = Number.POSITIVE_INFINITY
  let progressAt = Date.now()
  bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true)
  try {
    while (bot.entities[target.id] === target && Date.now() < until) {
      stopIfAsked(signal)
      if (bot.health <= LOW_HEALTH) {
        await backAway(bot, target)
        return 'retreated'
      }
      const distance = target.position.distanceTo(bot.entity.position)
      if (distance > GIVE_UP_AT) return 'lost_sight'
      if (distance <= REACH && Date.now() - hitAt >= cooldown) {
        await bot.lookAt(target.position.offset(0, target.height * 0.8, 0), true)
        bot.attack(target)
        hitAt = Date.now()
        progressAt = hitAt
      }
      if (distance < nearest - 0.5) {
        nearest = distance
        progressAt = Date.now()
      }
      if (Date.now() - progressAt > NO_PROGRESS_MS) {
        leaveAlone(target)
        return 'lost_sight'
      }
      await sleep(50)
    }
  } finally {
    bot.pathfinder.setGoal(null)
  }
  return bot.entities[target.id] === target ? 'lost_sight' : 'won'
}

/** What she does by herself between two steps of anything. A creeper is worth running from, not hitting. */
export async function reactToDanger(body: Body, range = 5): Promise<boolean> {
  const danger = body.defends ? threat(body.bot, range) : null
  if (!danger) return false
  if (danger.name === 'creeper' || body.bot.health <= LOW_HEALTH) await backAway(body.bot, danger)
  else await fight(body, danger)
  return true
}

/** The mob she was sent after, or empty for whatever is hostile. Players are never a target. */
function preyKind(bot: Bot, target: string | null): string {
  const kind = target ? normalizeName(target).replace(/^(mobs?|monsters?|hostile)$/, '') : ''
  if (kind === 'player' || Object.keys(bot.players).some((name) => name.toLowerCase() === kind)) {
    throw new PlayerError('refused', 'she does not attack players')
  }
  if (kind && !bot.registry.entitiesByName[kind]) throw new PlayerError('unknown_name', `there is no mob "${kind}"`)
  return kind
}

function prey(bot: Bot, kind: string): Entity | null {
  return bot.nearestEntity(
    (entity) =>
      (kind ? entity.name === kind : isHostile(entity)) &&
      entity.position.distanceTo(bot.entity.position) <= SEARCH_RANGE,
  )
}

export async function hunt(body: Body, target: string | null, count: number): Promise<string> {
  const { bot, signal } = body
  const kind = preyKind(bot, target)
  let won = 0
  while (won < count) {
    stopIfAsked(signal)
    const mob = prey(bot, kind)
    const end = mob ? await fight(body, mob) : 'nobody_left'
    if (end === 'retreated') return `defeated ${won}, then backed off with ${Math.round(bot.health)}/20 health`
    if (end !== 'won') break
    won += 1
  }
  if (won === 0) throw new PlayerError('not_found', `no ${kind || 'hostile mob'} within reach`)
  return `defeated ${won} ${kind || 'hostile mobs'}`
}
