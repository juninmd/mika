import { describe, expect, it } from 'vitest'
import { type PlanRecipe, planCraft } from '../crafting-plan'

type Item = 'log' | 'planks' | 'stick' | 'table' | 'pickaxe' | 'diamond' | 'diamond_block' | 'diamond_pickaxe'
const ITEMS: Item[] = ['log', 'planks', 'stick', 'table', 'pickaxe', 'diamond', 'diamond_block', 'diamond_pickaxe']
const id = (item: Item) => ITEMS.indexOf(item)

const recipe = (needs: Partial<Record<Item, number>>, makes = 1, needsTable = false): PlanRecipe<string> => ({
  source: Object.keys(needs).join('+'),
  needs: Object.entries(needs).map(([item, count]) => ({ id: id(item as Item), count })),
  makes,
  needsTable,
})
// The recipes of the game itself, in the order in which they can mislead.
const BOOK: Partial<Record<Item, PlanRecipe<string>[]>> = {
  planks: [recipe({ log: 1 }, 4)],
  stick: [recipe({ planks: 2 }, 4)],
  table: [recipe({ planks: 4 })],
  pickaxe: [recipe({ planks: 3, stick: 2 }, 1, true)],
  diamond: [recipe({ diamond_block: 1 }, 9)],
  diamond_block: [recipe({ diamond: 9 }, 1, true)],
  diamond_pickaxe: [recipe({ diamond: 3, stick: 2 }, 1, true)],
}
const plan = (item: Item, count: number, bag: Partial<Record<Item, number>>) =>
  planCraft(
    id(item),
    count,
    new Map(Object.entries(bag).map(([name, amount]) => [id(name as Item), amount])),
    (wanted) => BOOK[ITEMS[wanted]] ?? [],
  )

describe('planCraft', () => {
  it('goes from logs to a pickaxe through what comes in between, in an order that can be carried out', () => {
    const result = plan('pickaxe', 1, { log: 2 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const bag = new Map([[id('log'), 2]])
    for (const { itemId, recipe: step, times } of result.steps) {
      for (const need of step.needs) {
        const left = (bag.get(need.id) ?? 0) - need.count * times
        expect(left, `${ITEMS[need.id]} for ${ITEMS[itemId]}`).toBeGreaterThanOrEqual(0)
        bag.set(need.id, left)
      }
      bag.set(itemId, (bag.get(itemId) ?? 0) + step.makes * times)
    }
    expect(bag.get(id('pickaxe'))).toBe(1)
  })

  it('says what has to be found, not what would be made from it', () => {
    expect(plan('pickaxe', 1, { log: 1 })).toMatchObject({ ok: false })
    expect(plan('diamond_pickaxe', 1, { stick: 2 })).toEqual({ ok: false, missing: [{ id: id('diamond'), count: 3 }] })
  })

  it('opens a block she carries when that is where the diamonds are', () => {
    expect(plan('diamond_pickaxe', 1, { stick: 2, diamond_block: 1 }).ok).toBe(true)
  })

  it('makes only what is short', () => {
    const result = plan('pickaxe', 1, { planks: 3, stick: 2 })
    expect(result.ok && result.steps.map((step) => ITEMS[step.itemId])).toEqual(['pickaxe'])
  })
})
