import type { Bot } from 'mineflayer'
import { isHostile, otherPlayers } from './world'

const NEAR = 24
const MAX_LISTED = 24

function timeOfDay(bot: Bot): string {
  const tick = bot.time.timeOfDay
  if (tick < 11_500) return 'day'
  return tick < 13_000 ? 'sunset' : tick < 23_000 ? 'night' : 'sunrise'
}

function mobsNear(bot: Bot): Record<string, number> {
  const mobs: Record<string, number> = {}
  for (const entity of Object.values(bot.entities)) {
    if (!isHostile(entity) || entity.position.distanceTo(bot.entity.position) > NEAR) continue
    const name = entity.name ?? 'mob'
    mobs[name] = (mobs[name] ?? 0) + 1
  }
  return mobs
}

/** What she would tell somebody who asks how it is going in there. */
export function describe(bot: Bot, task: string | null, ownerNick: string) {
  const { x, y, z } = bot.entity.position.floored()
  const items: Record<string, number> = {}
  for (const item of bot.inventory.items()) items[item.name] = (items[item.name] ?? 0) + item.count
  const people = otherPlayers(bot)
  const user = people.find((name) => name.toLowerCase() === ownerNick.toLowerCase())
  const entity = user ? bot.players[user]?.entity : undefined
  return {
    version: bot.version,
    task,
    health: Math.round(bot.health),
    food: Math.round(bot.food),
    position: { x, y, z },
    dimension: String(bot.game.dimension).replace('minecraft:', ''),
    timeOfDay: timeOfDay(bot),
    raining: bot.isRaining,
    carrying: Object.fromEntries(
      Object.entries(items)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_LISTED),
    ),
    playersOnline: people.slice(0, MAX_LISTED),
    userDistance: entity ? Math.round(entity.position.distanceTo(bot.entity.position)) : null,
    hostileNearby: mobsNear(bot),
  }
}
