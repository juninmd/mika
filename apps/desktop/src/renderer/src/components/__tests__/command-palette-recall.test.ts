import { describe, expect, it, vi } from 'vitest'
import { groupPaletteItems } from '../command-palette-items'
import {
  buildRecallGroups,
  memoryJumpQuery,
  RECALL_GROUP_LIMIT,
  type RecallDeps,
  type RecallPerson,
  type RecallSources,
} from '../command-palette-recall'

const t = ((key: string) => key) as unknown as RecallDeps['t']

function deps(overrides: Partial<RecallDeps> = {}): RecallDeps {
  return {
    t,
    onOpenHistory: vi.fn(),
    onOpenPerson: vi.fn(),
    ...overrides,
  }
}

const sources: RecallSources = {
  conversations: [
    {
      id: 'c-old',
      role: 'assistant',
      content: 'Terminamos a fase final de Elden Ring ontem à noite.',
      timestamp: 1_000,
      sessionId: 's-main',
      sessionTitle: 'Conversa principal',
    },
    {
      id: 'c-new',
      role: 'user',
      content: 'Hoje joguei Elden Ring com o Bruno.',
      timestamp: 2_000,
      sessionId: 's-malenia',
      sessionTitle: 'Malenia',
    },
    {
      id: 'c-other',
      role: 'user',
      content: 'Bom dia, Mika.',
      timestamp: 3_000,
      sessionId: 's-main',
      sessionTitle: 'Conversa principal',
    },
  ],
  memories: [
    {
      id: 'm-1',
      content: 'User: Hoje joguei Elden Ring com o Bruno.\nMika: Que fase incrível!',
      type: 'conversation',
      timestamp: 2_500,
    },
  ],
  people: [
    {
      id: 'p-1',
      primaryName: 'Bruno',
      type: 'real_person',
      relationToUser: 'irmão',
      lastSeenAt: 2_100,
    },
  ],
}

describe('buildRecallGroups', () => {
  it('skips recall until the query has at least two characters', () => {
    expect(buildRecallGroups(sources, '', deps())).toEqual([])
    expect(buildRecallGroups(sources, ' E ', deps())).toEqual([])
  })

  it('groups accent-insensitive matches across conversations, memories and people', () => {
    const groups = buildRecallGroups(sources, 'elden', deps())
    expect(groups.map((group) => group.group)).toEqual([
      'shell.palette.recall.conversations',
      'shell.palette.recall.memories',
    ])
    expect(groups[0]?.items.map((item) => item.id)).toEqual(['recall-conversation:c-new', 'recall-conversation:c-old'])
    expect(groups[1]?.items[0]?.label).toContain('Elden Ring')

    const people = buildRecallGroups(sources, 'BRUNO', deps()).find(
      (group) => group.group === 'shell.palette.recall.people',
    )
    expect(people?.items[0]?.label).toBe('Bruno')
    expect(people?.items[0]?.description).toContain('irmão')
  })

  it('ranks prefix matches before inner matches and recency inside the same match', () => {
    const groups = buildRecallGroups(
      {
        ...sources,
        conversations: [
          { id: 'inner', role: 'user', content: 'falei sobre banco', timestamp: 5_000 },
          { id: 'prefix-old', role: 'user', content: 'banco fica perto', timestamp: 1_000 },
          { id: 'prefix-new', role: 'user', content: 'Banco novo abriu', timestamp: 2_000 },
        ],
      },
      'banco',
      deps(),
    )
    expect(groups[0]?.items.map((item) => item.id)).toEqual([
      'recall-conversation:prefix-new',
      'recall-conversation:prefix-old',
      'recall-conversation:inner',
    ])
  })

  it('caps each group to the limit', () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      id: `c-${index}`,
      role: 'user',
      content: `Elden Ring ${index}`,
      timestamp: index,
    }))
    const groups = buildRecallGroups({ ...sources, conversations: many }, 'elden', deps())
    expect(groups[0]?.items).toHaveLength(RECALL_GROUP_LIMIT)
  })

  it('labels conversation hits with their session title and jumps to that exact conversation', () => {
    const d = deps()
    const groups = buildRecallGroups(sources, 'eld', d)
    expect(groups[0]?.items[0]?.description).toContain('Malenia')
    expect(groups[0]?.items[1]?.description).toContain('Conversa principal')
    groups[0]?.items[0]?.onSelect()
    expect(d.onOpenHistory).toHaveBeenCalledWith('eld', 'c-new', 's-malenia')
  })

  it('jumps a memory using the matching line without the speaker label', () => {
    const d = deps()
    const groups = buildRecallGroups(sources, 'elden', d)
    groups[1]?.items[0]?.onSelect()
    expect(d.onOpenHistory).toHaveBeenCalledWith('Hoje joguei Elden Ring com o Bruno.')
  })

  it('opens the person card when a person result is selected', () => {
    const d = deps()
    const person: RecallPerson | undefined = sources.people[0]
    const people = buildRecallGroups(sources, 'irmão', d).find((group) => group.group === 'shell.palette.recall.people')
    people?.items[0]?.onSelect()
    expect(d.onOpenPerson).toHaveBeenCalledWith(person)
  })
})

describe('memoryJumpQuery', () => {
  it('falls back to the first line when the query is not in a line anymore', () => {
    expect(memoryJumpQuery('User: oi\nMika: tudo bem?', 'sumiu')).toBe('oi')
  })

  it('strips the speaker label and collapses whitespace', () => {
    expect(memoryJumpQuery('User:   joguei   Elden Ring\nMika: legal', 'elden')).toBe('joguei Elden Ring')
  })

  it('keeps the matched term inside a window when the matching line is long', () => {
    const line = `${'a'.repeat(200)} Elden Ring ${'b'.repeat(200)}`
    const snippet = memoryJumpQuery(`User: ${line}`, 'elden')
    expect(snippet.length).toBeLessThanOrEqual(140)
    expect(snippet.toLowerCase()).toContain('elden ring')
  })
})

describe('groupPaletteItems with recall groups', () => {
  it('puts recall hits first and keeps command results after them', () => {
    const recall = buildRecallGroups(sources, 'elden', deps())
    const command = {
      id: 'cmd',
      label: 'Buscar elden',
      icon: () => null,
      group: 'g',
      onSelect: () => {},
    } as never
    const result = groupPaletteItems([command], 'elden', t, recall)
    expect(result.grouped.map((group) => group.group)).toEqual([
      'shell.palette.recall.conversations',
      'shell.palette.recall.memories',
      '',
    ])
    expect(result.flat[0]?.id).toBe('recall-conversation:c-new')
    expect(result.flat.some((item) => item.id === 'cmd')).toBe(true)
    expect(groupPaletteItems([], '', t, recall).grouped).toEqual([])
  })
})
