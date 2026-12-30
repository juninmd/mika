import type { Bot } from 'mineflayer'
import { PlayerError } from '../../protocol'

const HARMFUL = new Set(['rotten_flesh', 'spider_eye', 'poisonous_potato', 'pufferfish', 'chicken', 'suspicious_stew'])
/** Too good to eat without being asked. */
const PRECIOUS = new Set(['golden_apple', 'enchanted_golden_apple', 'chorus_fruit'])
const FULL = 20

function bestFood(bot: Bot) {
  return bot.inventory
    .items()
    .filter((item) => bot.registry.foodsByName[item.name] && !HARMFUL.has(item.name) && !PRECIOUS.has(item.name))
    .sort((a, b) => foodPoints(bot, b.name) - foodPoints(bot, a.name))[0]
}

function foodPoints(bot: Bot, name: string): number {
  return bot.registry.foodsByName[name]?.foodPoints ?? 0
}

export async function eat(bot: Bot): Promise<string> {
  if (bot.food >= FULL) return 'she is not hungry'
  const food = bestFood(bot)
  if (!food) throw new PlayerError('no_food', 'she carries nothing good to eat')
  await bot.equip(food, 'hand')
  await bot.consume()
  return `ate ${food.name}`
}

/** Hungry enough to stop sprinting, or hurt: a full stomach is what heals. */
export async function eatIfNeeded(bot: Bot): Promise<void> {
  const needs = bot.food <= 14 || (bot.health < 14 && bot.food < FULL)
  if (needs && bestFood(bot)) await eat(bot)
}
