/** What one craft takes and gives. */
export interface PlanRecipe<R> {
  source: R
  needs: Array<{ id: number; count: number }>
  makes: number
  needsTable: boolean
}

export interface PlanStep<R> {
  itemId: number
  recipe: PlanRecipe<R>
  times: number
}

export type CraftPlan<R> =
  { ok: true; steps: PlanStep<R>[] } | { ok: false; missing: Array<{ id: number; count: number }> }

const MAX_DEPTH = 4

/**
 * The crafts, in order, that turn what she carries into `count` more of an item: a pickaxe from logs goes through
 * planks and sticks. Nothing is crafted before the whole way is known, so a request that cannot be met costs no wood.
 */
export function planCraft<R>(
  itemId: number,
  count: number,
  carried: ReadonlyMap<number, number>,
  recipesOf: (itemId: number) => PlanRecipe<R>[],
): CraftPlan<R> {
  type Attempt = { stock: Map<number, number>; steps: PlanStep<R>[]; missing: Map<number, number> }

  const size = (missing: Map<number, number>) => [...missing.values()].reduce((sum, value) => sum + value, 0)

  const isMadeFrom = (id: number, part: number) =>
    id === part || recipesOf(id).some((recipe) => recipe.needs.some((need) => need.id === part))
  /** A block of diamonds is made of diamonds: naming it as what is missing would send her in circles. */
  const goesInCircles = (attempt: Attempt, id: number) =>
    [...attempt.missing.keys()].some((missing) => isMadeFrom(missing, id))

  function make(id: number, amount: number, stock: ReadonlyMap<number, number>, trail: number[]): Attempt {
    const lacking: Attempt = { stock: new Map(stock), steps: [], missing: new Map([[id, amount]]) }
    if (trail.length >= MAX_DEPTH || trail.includes(id)) return lacking
    const best = closest(id, amount, stock, trail)
    if (!best) return lacking
    // Asked for a pickaxe, "a pickaxe" is no answer: it is its parts that are missing.
    return trail.length === 0 || size(best.missing) < amount ? best : lacking
  }

  /** The recipe that gets there, or the one that lacks the least. */
  function closest(id: number, amount: number, stock: ReadonlyMap<number, number>, trail: number[]): Attempt | null {
    let best: Attempt | null = null
    for (const recipe of recipesOf(id)) {
      const attempt = follow(id, recipe, Math.ceil(amount / recipe.makes), stock, [...trail, id])
      if (attempt.missing.size === 0) return attempt
      if (goesInCircles(attempt, id)) continue
      if (!best || size(attempt.missing) < size(best.missing)) best = attempt
    }
    return best
  }

  function follow(
    id: number,
    recipe: PlanRecipe<R>,
    times: number,
    from: ReadonlyMap<number, number>,
    trail: number[],
  ) {
    const attempt: Attempt = { stock: new Map(from), steps: [], missing: new Map() }
    for (const need of recipe.needs) {
      const wanted = need.count * times
      const short = wanted - (attempt.stock.get(need.id) ?? 0)
      if (short > 0) {
        const part = make(need.id, short, attempt.stock, trail)
        attempt.stock = part.stock
        attempt.steps.push(...part.steps)
        for (const [key, value] of part.missing) attempt.missing.set(key, (attempt.missing.get(key) ?? 0) + value)
      }
      attempt.stock.set(need.id, Math.max(0, (attempt.stock.get(need.id) ?? 0) - wanted))
    }
    attempt.steps.push({ itemId: id, recipe, times })
    attempt.stock.set(id, (attempt.stock.get(id) ?? 0) + recipe.makes * times)
    return attempt
  }

  const result = make(itemId, count, carried, [])
  if (result.missing.size === 0) return { ok: true, steps: result.steps }
  return { ok: false, missing: [...result.missing].map(([id, amount]) => ({ id, count: amount })) }
}
