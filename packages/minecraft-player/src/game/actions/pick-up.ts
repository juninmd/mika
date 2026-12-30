import { goals } from 'mineflayer-pathfinder'
import { type Body, sleep, stopIfAsked } from '../world'
import { walkTo } from './move'

const PICK_UP_RANGE = 8
const APPEARS_MS = 400
const TAKEN_MS = 1200

/** Walks over what lies around a spot. One that fell where she cannot reach stays there. */
export async function pickUp(body: Body, spot: { x: number; y: number; z: number }): Promise<void> {
  const { bot, signal } = body
  await sleep(APPEARS_MS)
  const center = bot.entity.position.clone().set(spot.x, spot.y, spot.z)
  const dropped = Object.values(bot.entities).filter(
    (entity) => entity.name === 'item' && entity.position.distanceTo(center) <= PICK_UP_RANGE,
  )
  for (const item of dropped) {
    stopIfAsked(signal)
    const lies = () => bot.entities[item.id] === item
    if (!lies()) continue
    const { x, y, z } = item.position
    if (!(await walkTo(body, new goals.GoalNear(x, y, z, 0.8), 6000))) continue
    // A fresh drop cannot be taken for half a second, even by someone standing on it.
    for (const until = Date.now() + TAKEN_MS; lies() && Date.now() < until; ) await sleep(50)
  }
}
