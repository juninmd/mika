import { normalizeName } from '../../names'
import { PlayerError } from '../../protocol'
import { type Body, owner, sleep } from '../world'
import { come } from './move'

const THROW_RANGE = 1
const TURN_MS = 150

/** Walks to the user and drops the items at their feet. `count` 0 is all of them. */
export async function give(body: Body, name: string, count: number): Promise<string> {
  const { bot } = body
  const wanted = normalizeName(name)
  const matches = (item: { name: string }) =>
    item.name === wanted || (['wood', 'log', 'logs'].includes(wanted) && /_(log|stem)$/.test(item.name))
  const stacks = bot.inventory.items().filter(matches)
  if (stacks.length === 0) throw new PlayerError('missing_items', `she carries no ${wanted}`)
  await come(body, THROW_RANGE)
  await bot.lookAt(owner(body).position.offset(0, 1, 0), true)
  // The throw goes where the server thinks she looks, and it hears of the turn on the next tick.
  await sleep(TURN_MS)
  let left = count || Number.POSITIVE_INFINITY
  let given = 0
  for (const stack of stacks) {
    const part = Math.min(left, stack.count)
    if (part <= 0) break
    await bot.toss(stack.type, null, part)
    await sleep(250)
    left -= part
    given += part
  }
  return `gave ${given} ${wanted} to the user`
}
