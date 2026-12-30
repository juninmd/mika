import { goals } from 'mineflayer-pathfinder'
import { isWood, whatToBreak } from '../../names'
import { PlayerError } from '../../protocol'
import { type Block, type Body, countCarried, itemName, stopIfAsked } from '../world'
import { eatIfNeeded } from './eat'
import { reactToDanger } from './fight'
import { walkTo } from './move'
import { pickUp } from './pick-up'

const SEARCH_RANGE = 48
const LIMIT_MS = 10 * 60_000
const CANDIDATES = 128

/** A log with leaves that grew by themselves around it is a tree; without them it may be a wall. */
function isTree(body: Body, log: Block): boolean {
  const { bot } = body
  for (let up = 0; up <= 8; up += 2) {
    for (const [dx, dz] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ] as const) {
      const near = bot.blockAt(log.position.offset(dx, up, dz))
      if (near && /_(leaves|wart_block)$/.test(near.name) && String(near.getProperties().persistent) !== 'true') {
        return true
      }
    }
  }
  return false
}

function nearest(body: Body, blockIds: number[], tried: Set<string>): Block | null {
  const spots = body.bot.findBlocks({ matching: blockIds, maxDistance: SEARCH_RANGE, count: CANDIDATES })
  for (const spot of spots) {
    if (tried.has(spot.toString())) continue
    const block = body.bot.blockAt(spot)
    if (block && (!isWood(block.name) || isTree(body, block))) return block
    tried.add(spot.toString())
  }
  return null
}

function requireTool(body: Body, block: Block): void {
  const { bot } = body
  const useful = Object.keys(block.harvestTools ?? {}).map(Number)
  if (useful.length === 0 || countCarried(bot, useful) > 0) return
  const names = useful.map((id) => itemName(bot, id)).filter((name) => !/^(golden|copper)_/.test(name))
  throw new PlayerError('needs_tool', `${block.name} needs one of: ${names.join(', ')}. Craft or ask for one first`)
}

async function breakBlock(body: Body, block: Block): Promise<boolean> {
  const { bot } = body
  if (!(await walkTo(body, new goals.GoalLookAtBlock(block.position, bot.world, { reach: 4 }), 40_000))) return false
  const tool = bot.pathfinder.bestHarvestTool(block)
  if (tool && bot.heldItem?.type !== tool.type) await bot.equip(tool, 'hand')
  const there = bot.blockAt(block.position)
  if (!there || there.type !== block.type || !bot.canDigBlock(there)) return false
  await bot.dig(there)
  await pickUp(body, block.position)
  return true
}

export async function collect(body: Body, name: string, count: number): Promise<string> {
  const { bot, signal } = body
  const { blockIds, itemIds } = whatToBreak(bot.registry, name)
  const before = countCarried(bot, itemIds)
  const gained = () => countCarried(bot, itemIds) - before
  const tried = new Set<string>()
  const until = Date.now() + LIMIT_MS
  let ending = ''
  while (gained() < count) {
    stopIfAsked(signal)
    await reactToDanger(body)
    await eatIfNeeded(bot)
    if (bot.inventory.emptySlotCount() === 0) ending = 'the bag is full'
    if (Date.now() > until) ending = 'it was taking too long'
    const block = ending ? null : nearest(body, blockIds, tried)
    if (!block) {
      ending ||= 'there is no more within reach'
      break
    }
    requireTool(body, block)
    if (!(await breakBlock(body, block))) tried.add(block.position.toString())
  }
  if (gained() < count) await pickUp(body, bot.entity.position)
  const got = gained()
  if (got === 0) throw new PlayerError('not_found', `no ${name} collected: ${ending}`)
  return got >= count ? `collected ${got} ${name}` : `collected ${got} of ${count} ${name}: ${ending}`
}
