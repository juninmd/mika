import minecraftData from 'minecraft-data'
import { describe, expect, it } from 'vitest'
import { isNatural, itemNamed, whatToBreak } from '../names'

const data = minecraftData('1.21.11')
const blocks = (name: string) => whatToBreak(data, name).blockIds.map((id) => data.blocks[id].name)
const items = (name: string) => whatToBreak(data, name).itemIds.map((id) => data.items[id].name)

describe('what she breaks', () => {
  // The house of the owner is made of these.
  it.each(['oak_planks', 'cobblestone', 'glass', 'chest', 'stone_bricks', 'white_bed', 'stripped_oak_log', 'furnace'])(
    'never takes %s for something the world grew',
    (block) => {
      expect(isNatural(block)).toBe(false)
    },
  )

  it('gets cobblestone from stone, not from a wall of cobblestone', () => {
    expect(blocks('cobblestone')).toContain('stone')
    expect(blocks('cobblestone')).not.toContain('cobblestone')
    expect(items('cobblestone')).toEqual(['cobblestone'])
  })

  it('finds an ore in both kinds of rock, asked by the ore or by what it leaves', () => {
    for (const name of ['iron', 'iron_ore', 'raw_iron']) {
      expect(blocks(name).sort(), name).toEqual(['deepslate_iron_ore', 'iron_ore'])
    }
  })

  it('takes any wood for "wood"', () => {
    expect(items('wood')).toEqual(expect.arrayContaining(['oak_log', 'birch_log', 'crimson_stem']))
  })

  it('tells what is part of a build from what does not exist', () => {
    expect(() => whatToBreak(data, 'chest')).toThrow(expect.objectContaining({ code: 'not_collectable' }))
    expect(() => whatToBreak(data, 'mithril_ore')).toThrow(expect.objectContaining({ code: 'unknown_name' }))
  })
})

describe('itemNamed', () => {
  it('forgives how a model writes a name, and offers close ones for a wrong one', () => {
    expect(itemNamed(data, 'minecraft:Wooden Pickaxe').name).toBe('wooden_pickaxe')
    expect(itemNamed(data, 'sticks').name).toBe('stick')
    expect(() => itemNamed(data, 'wood_pickaxe')).toThrow(/wooden_pickaxe/)
  })
})
