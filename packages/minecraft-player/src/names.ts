import type { IndexedData } from 'minecraft-data'
import { PlayerError } from './protocol'

const WOOD = /_(log|stem)$/
const NATURAL = new Set([
  ...['stone', 'deepslate', 'granite', 'diorite', 'andesite', 'tuff', 'calcite', 'netherrack', 'end_stone', 'basalt'],
  ...['dirt', 'grass_block', 'coarse_dirt', 'podzol', 'mycelium', 'mud', 'clay', 'sand', 'red_sand', 'gravel'],
  ...['snow', 'snow_block', 'ice', 'cactus', 'sugar_cane', 'pumpkin', 'melon', 'obsidian', 'glowstone', 'bamboo'],
  ...['brown_mushroom', 'red_mushroom', 'dandelion', 'poppy', 'short_grass', 'tall_grass', 'kelp', 'vine', 'cobweb'],
  ...['ancient_debris', 'amethyst_cluster', 'soul_sand', 'magma_block', 'moss_block', 'nether_wart_block'],
])
const GROUPS: Record<string, RegExp> = {
  wood: WOOD,
  log: WOOD,
  logs: WOOD,
  tree: WOOD,
  iron: /^(deepslate_)?iron_ore$/,
  gold: /^(deepslate_|nether_)?gold_ore$/,
  copper: /^(deepslate_)?copper_ore$/,
}

/** Blocks the world grows by itself. Anything else may be part of what somebody built. */
export function isNatural(blockName: string): boolean {
  return (
    NATURAL.has(blockName) ||
    /_(ore|leaves)$/.test(blockName) ||
    (WOOD.test(blockName) && !blockName.startsWith('stripped_'))
  )
}

export function isWood(blockName: string): boolean {
  return WOOD.test(blockName)
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/^minecraft:/, '')
    .replace(/[\s-]+/g, '_')
}

/** The names that share the most words with the wanted one. */
function similar(names: Iterable<string>, wanted: string): string[] {
  const parts = wanted.split('_').filter((part) => part.length > 2)
  const shared = (name: string) => parts.filter((part) => name.includes(part)).length
  return [...names]
    .filter((name) => shared(name) > 0)
    .sort((one, other) => shared(other) - shared(one))
    .slice(0, 6)
}

function dropsOf(block: { drops?: unknown[] }): number[] {
  return (block.drops ?? []).filter((drop): drop is number => typeof drop === 'number')
}

export interface Collectable {
  blockIds: number[]
  itemIds: number[]
}

/** "wood", "coal", "cobblestone" or "iron_ore": the blocks to break and the items they leave. */
export function whatToBreak(data: IndexedData, name: string): Collectable {
  const wanted = normalizeName(name)
  const natural = data.blocksArray.filter((block) => isNatural(block.name))
  const group = GROUPS[wanted]
  const item = data.itemsByName[wanted]
  const byName = natural.filter((block) =>
    group ? group.test(block.name) : block.name === wanted || block.name === `deepslate_${wanted}`,
  )
  const byDrop = item ? natural.filter((block) => dropsOf(block).includes(item.id)) : []
  const blocks = byDrop.length > 0 && !group ? byDrop : byName
  if (blocks.length === 0) {
    const known = data.blocksByName[wanted] !== undefined || item !== undefined
    throw new PlayerError(
      known ? 'not_collectable' : 'unknown_name',
      known
        ? `${wanted} is not something that grows in the world: it may be part of a build, or it has to be crafted`
        : `there is no "${wanted}" in this version; similar: ${similar(
            natural.map((block) => block.name),
            wanted,
          ).join(', ')}`,
    )
  }
  const itemIds = item && byDrop.length > 0 && !group ? [item.id] : [...new Set(blocks.flatMap(dropsOf))]
  return { blockIds: blocks.map((block) => block.id), itemIds }
}

export function itemNamed(data: IndexedData, name: string): { id: number; name: string } {
  const wanted = normalizeName(name)
  const item = data.itemsByName[wanted] ?? data.itemsByName[wanted.replace(/s$/, '')]
  if (item) return { id: item.id, name: item.name }
  throw new PlayerError(
    'unknown_name',
    `there is no item "${wanted}" in this version; similar: ${similar(Object.keys(data.itemsByName), wanted).join(', ')}`,
  )
}
