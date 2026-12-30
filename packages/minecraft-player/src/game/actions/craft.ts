import type { Bot } from 'mineflayer'
import { goals } from 'mineflayer-pathfinder'
import { type PlanRecipe, type PlanStep, planCraft } from '../../crafting-plan'
import { itemNamed } from '../../names'
import { PlayerError } from '../../protocol'
import { type Block, type Body, carried, itemName, type Recipe, sleep, stopIfAsked } from '../world'
import { walkTo } from './move'
import { pickUp } from './pick-up'

const TABLE_RANGE = 24
const PLACE_RANGE = 3
const PLACE_TRIES = 4
const EXTRA_ATTEMPTS = 3
const HAND_GRID_END = 5
const SETTLE_MS = 100

// mineflayer does this itself after a craft on a table, but not after one by hand.
type BotInternals = Bot & {
  _syncWindow(window: Bot['inventory']): Promise<void>
  _client: { write(packet: string, data: object): void }
}

function recipesOf(bot: Bot, itemId: number): PlanRecipe<Recipe>[] {
  // `true` stands for "a table is at hand": where to find one is settled after the plan.
  return bot.recipesAll(itemId, null, true as unknown as Block).map((recipe) => ({
    source: recipe,
    needs: recipe.delta.filter((part) => part.count < 0).map((part) => ({ id: part.id, count: -part.count })),
    makes: recipe.result.count,
    needsTable: recipe.requiresTable,
  }))
}

function tableNear(bot: Bot): Block | null {
  return bot.findBlock({ matching: bot.registry.blocksByName.crafting_table.id, maxDistance: TABLE_RANGE })
}

/** Free ground beside her, nearest first. */
function groundForTable(bot: Bot): Block[] {
  const feet = bot.entity.position.floored()
  const spots: Block[] = []
  for (let dx = -PLACE_RANGE; dx <= PLACE_RANGE; dx++) {
    for (let dz = -PLACE_RANGE; dz <= PLACE_RANGE; dz++) {
      if (Math.abs(dx) + Math.abs(dz) < 2) continue
      const ground = bot.blockAt(feet.offset(dx, -1, dz))
      const above = bot.blockAt(feet.offset(dx, 0, dz))
      if (ground?.boundingBox === 'block' && above?.name === 'air') spots.push(ground)
    }
  }
  const far = (spot: Block) => spot.position.distanceTo(feet)
  return spots.sort((one, other) => far(one) - far(other)).slice(0, PLACE_TRIES)
}

/** A server may refuse a spot (someone standing there, protected ground), so she tries a few. */
async function placeTable(body: Body): Promise<Block> {
  const { bot, signal } = body
  let refusal = 'there is no free ground here for a crafting table'
  for (const ground of groundForTable(bot)) {
    stopIfAsked(signal)
    const item = bot.inventory.items().find((held) => held.name === 'crafting_table')
    if (!item) break
    await bot.equip(item, 'hand')
    try {
      await bot.placeBlock(ground, ground.position.clone().set(0, 1, 0))
    } catch (error) {
      refusal = `the server does not let her place a crafting table here (${(error as Error).message})`
      continue
    }
    const placed = bot.blockAt(ground.position.offset(0, 1, 0))
    if (placed?.name === 'crafting_table') return placed
  }
  throw new PlayerError('no_table', refusal)
}

export async function craft(body: Body, name: string, count: number): Promise<string> {
  const { bot } = body
  const wanted = itemNamed(bot.registry, name)
  const tableItem = bot.registry.itemsByName.crafting_table.id
  if (recipesOf(bot, wanted.id).length === 0) {
    throw new PlayerError('no_recipe', `${wanted.name} is not made on a crafting table (it may need a furnace)`)
  }
  const plan = planCraft(wanted.id, count, carried(bot), (id) => recipesOf(bot, id))
  if (!plan.ok) throw lacking(bot, wanted.name, plan.missing)

  let table = plan.steps.some((step) => step.recipe.needsTable) ? tableNear(bot) : null
  let placed = false
  if (plan.steps.some((step) => step.recipe.needsTable) && !table) {
    // What the table costs counts too: planned together, or the pickaxe would take its planks.
    if ((carried(bot).get(tableItem) ?? 0) === 0 && wanted.id !== tableItem) {
      await craftTableToo(body, wanted, count)
    }
    table = await placeTable(body)
    placed = true
  }
  try {
    if (table && !placed) await reach(body, table)
    for (const step of planAgain(bot, wanted.id, count)) {
      await craftStep(body, step, table)
    }
  } finally {
    if (table && placed) await takeBack(body, table)
  }
  return `crafted ${count} ${wanted.name}`
}

function planAgain(bot: Bot, itemId: number, count: number) {
  const plan = planCraft(itemId, count, carried(bot), (id) => recipesOf(bot, id))
  if (!plan.ok) throw lacking(bot, itemName(bot, itemId), plan.missing)
  return plan.steps
}

function lacking(bot: Bot, name: string, missing: Array<{ id: number; count: number }>): PlayerError {
  const list = missing.map((part) => `${part.count} ${itemName(bot, part.id)}`).join(', ')
  return new PlayerError('missing_items', `to craft ${name} she still needs ${list}`)
}

async function craftTableToo(body: Body, wanted: { id: number; name: string }, count: number): Promise<void> {
  const { bot } = body
  const tableItem = bot.registry.itemsByName.crafting_table.id
  const TOGETHER = -1
  const both: PlanRecipe<Recipe | null> = {
    source: null,
    needs: [
      { id: tableItem, count: 1 },
      { id: wanted.id, count: count + (carried(bot).get(wanted.id) ?? 0) },
    ],
    makes: 1,
    needsTable: false,
  }
  const plan = planCraft<Recipe | null>(TOGETHER, 1, carried(bot), (id) =>
    id === TOGETHER ? [both] : recipesOf(bot, id),
  )
  if (!plan.ok) throw lacking(bot, `${wanted.name} with no crafting table around`, plan.missing)
  for (const step of planAgain(bot, tableItem, 1)) await craftStep(body, step, null)
}

/**
 * The server has the last word on what is in the bag, and it can drop a click made too soon.
 * So each craft is checked against its own list, and tried again when it did not count.
 */
async function craftStep(body: Body, step: PlanStep<Recipe>, table: Block | null): Promise<void> {
  const { bot, signal } = body
  const target = (carried(bot).get(step.itemId) ?? 0) + step.recipe.makes * step.times
  let attempts = step.times + EXTRA_ATTEMPTS
  while ((carried(bot).get(step.itemId) ?? 0) < target) {
    stopIfAsked(signal)
    if (attempts-- === 0) {
      throw new PlayerError('craft_failed', `the server did not confirm the ${itemName(bot, step.itemId)}`)
    }
    await bot.craft(step.recipe.source, 1, step.recipe.needsTable && table ? table : undefined)
    await settle(bot)
  }
}

/** Gets back whatever a dropped click left on the cursor or in the grid, then the server's list. */
async function settle(bot: Bot): Promise<void> {
  const { _syncWindow: sync, _client: client } = bot as BotInternals
  await sync(bot.inventory)
  const left = bot.inventory.selectedItem ?? bot.inventory.slots.slice(0, HAND_GRID_END).find(Boolean)
  if (!left) return
  client.write('close_window', { windowId: 0 })
  await sleep(SETTLE_MS)
  await sync(bot.inventory)
}

async function reach(body: Body, table: Block): Promise<void> {
  const { x, y, z } = table.position
  if (!(await walkTo(body, new goals.GoalNear(x, y, z, 2)))) {
    throw new PlayerError('no_table', 'she cannot reach the crafting table')
  }
}

async function takeBack(body: Body, table: Block): Promise<void> {
  await body.bot.dig(table)
  await pickUp(body, table.position)
}
