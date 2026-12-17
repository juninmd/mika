import { describe, expect, it } from 'vitest'
import { buildMemoryMap, DEFAULT_OPEN, type MapSource, toggleOpen } from '../memory-map'

const labels = { root: 'Mika', you: 'Você', people: 'Pessoas', moments: 'Momentos' }
const fact = (id: string, subject: string, text: string, updatedAt = 1) => ({
  id,
  subject,
  fact: text,
  confidence: 0.9,
  updatedAt,
})
const source = (over: Partial<MapSource> = {}): MapSource => ({
  facts: [],
  people: [],
  relationships: [],
  episodic: [],
  ...over,
})
const ids = (src: MapSource, open: ReadonlySet<string> = DEFAULT_OPEN) =>
  buildMemoryMap(src, open, labels).nodes.map((n) => n.id)

describe('buildMemoryMap', () => {
  const src = source({
    facts: [fact('a', 'usuário', 'gosta de café'), fact('b', 'Mãe', 'faz bolo'), fact('c', 'Rafa', 'joga Dota')],
    people: [{ id: 'p1', primaryName: 'Maria', aliases: ['mae'], type: 'family', notes: [] }],
    relationships: [{ id: 'r1', personId: 'p1', label: 'mãe', direction: 'user_to_person', confidence: 1 }],
  })

  it('files a fact under the person whose alias is its subject, ignoring accents and case', () => {
    const open = new Set([...DEFAULT_OPEN, 'person:p1'])
    const map = buildMemoryMap(src, open, labels)
    expect(map.edges.find((e) => e.to === 'fact:b')?.from).toBe('person:p1')
    expect(map.edges.find((e) => e.to === 'fact:a')?.from).toBe('branch:you')
  })

  it('keeps a person’s facts hidden until that person is opened, and labels the edge with the relationship', () => {
    expect(ids(src)).not.toContain('fact:b')
    const map = buildMemoryMap(src, DEFAULT_OPEN, labels)
    expect(map.edges.find((e) => e.to === 'person:p1')?.label).toBe('mãe')
  })

  it('turns an unknown subject into its own person node instead of dropping the fact', () => {
    expect(ids(src)).toContain('subject:rafa')
  })

  it('collapsing the root leaves only the root, and reopening restores the same map', () => {
    const closed = toggleOpen(DEFAULT_OPEN, 'root')
    expect(ids(src, closed)).toEqual(['root'])
    expect(ids(src, toggleOpen(closed, 'root'))).toEqual(ids(src))
  })

  it('caps a branch and reports how many exist so the UI can say so', () => {
    const many = source({ facts: Array.from({ length: 40 }, (_, i) => fact(`f${i}`, 'eu', `fato ${i}`, i)) })
    const map = buildMemoryMap(many, DEFAULT_OPEN, labels)
    const branch = map.nodes.find((n) => n.id === 'branch:you')
    expect(branch?.data).toMatchObject({ shown: 24, total: 40 })
    expect(map.nodes.filter((n) => n.data.kind === 'fact')).toHaveLength(24)
    expect(
      map.nodes.some((n) => n.id === 'fact:f39'),
      'newest facts win the cap',
    ).toBe(true)
  })

  it('places no two nodes on the same spot', () => {
    const many = source({
      facts: Array.from({ length: 24 }, (_, i) => fact(`f${i}`, 'eu', `fato ${i}`, i)),
      episodic: Array.from({ length: 24 }, (_, i) => ({ id: `e${i}`, content: `ep ${i}`, type: 'chat', timestamp: i })),
    })
    const spots = buildMemoryMap(many, DEFAULT_OPEN, labels).nodes.map((n) => `${n.x},${n.y}`)
    expect(new Set(spots).size).toBe(spots.length)
  })
})
