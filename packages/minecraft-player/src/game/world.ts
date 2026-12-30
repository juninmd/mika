import type { Bot } from 'mineflayer'
import { PlayerError } from '../protocol'

export type Entity = Bot['entity']
export type Block = NonNullable<ReturnType<Bot['blockAt']>>
export type Recipe = ReturnType<Bot['recipesAll']>[number]

/** What an action works with. `signal` ends it: the owner asked her to stop, or she died. */
export interface Body {
  bot: Bot
  signal: AbortSignal
  /** Name in Settings; without one, the only other person in the world. */
  ownerName: string
  /** Fights back when something attacks. */
  defends: boolean
}

/** Mobs that leave alone who leaves them alone. */
const NEUTRAL = new Set(['enderman', 'zombified_piglin', 'piglin', 'end_crystal', 'strider'])
export const LOW_HEALTH = 7

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function stopIfAsked(signal: AbortSignal): void {
  if (signal.aborted) throw new PlayerError('stopped', String(signal.reason ?? 'stopped'))
}

export function otherPlayers(bot: Bot): string[] {
  return Object.keys(bot.players).filter((name) => name !== bot.username)
}

export function ownerName(bot: Bot, configured: string): string {
  const others = otherPlayers(bot)
  const found = configured
    ? others.find((name) => name.toLowerCase() === configured.toLowerCase())
    : others.length === 1
      ? others[0]
      : undefined
  if (found) return found
  throw new PlayerError(
    'owner_not_found',
    configured
      ? `${configured} is not in this world now`
      : `nobody told her which player is the user (online: ${others.join(', ') || 'nobody'}): the nickname goes in Settings, Minecraft`,
  )
}

export function owner(body: Pick<Body, 'bot' | 'ownerName'>): Entity {
  const name = ownerName(body.bot, body.ownerName)
  const entity = body.bot.players[name]?.entity
  if (entity) return entity
  throw new PlayerError('owner_far', `${name} is in the world but too far away to be seen: ask them to come closer`)
}

export function isHostile(entity: Entity): boolean {
  return entity.kind === 'Hostile mobs' && !NEUTRAL.has(entity.name ?? '')
}

const OUT_OF_REACH_MS = 30_000
const outOfReach = new WeakMap<Entity, number>()

/** Behind a wall or under the floor: left alone for a while, or she would never get back to her task. */
export function leaveAlone(entity: Entity): void {
  outOfReach.set(entity, Date.now() + OUT_OF_REACH_MS)
}

/** The nearest mob that means harm, within `range` blocks. */
export function threat(bot: Bot, range: number): Entity | null {
  return bot.nearestEntity(
    (entity) =>
      isHostile(entity) &&
      (outOfReach.get(entity) ?? 0) < Date.now() &&
      entity.position.distanceTo(bot.entity.position) <= range &&
      Math.abs(entity.position.y - bot.entity.position.y) < 4,
  )
}

export function carried(bot: Bot): Map<number, number> {
  const items = new Map<number, number>()
  for (const item of bot.inventory.items()) items.set(item.type, (items.get(item.type) ?? 0) + item.count)
  return items
}

export function countCarried(bot: Bot, ids: number[]): number {
  const items = carried(bot)
  return ids.reduce((sum, id) => sum + (items.get(id) ?? 0), 0)
}

export function itemName(bot: Bot, id: number): string {
  return bot.registry.items[id]?.name ?? `item ${id}`
}
