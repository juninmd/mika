import { describe, expect, it } from 'vitest'
import { buildMemoryMap, DEFAULT_OPEN, type MapNode, type MapSource } from '../memory-map'
import {
  chainRelatedFacts,
  isSuperseded,
  LABEL_KEY,
  matchesOrigin,
  matchesQuery,
  matchingIds,
  ORIGINS,
  originOf,
  parseEpisodeSource,
  relatedNodes,
  replacementChain,
  toneOf,
} from '../memory-provenance'
import type { EpisodicMemory, LearnedFact } from '../memory-types'

const labels = {
  root: 'Memória',
  you: 'Sobre você',
  people: 'Pessoas',
  moments: 'Momentos',
  replacedBy: 'Substituído por',
}
const originLabels: Record<string, string> = {
  conversation: 'Conversa',
  manual: 'Manual',
  vision: 'Visão',
  gamer: 'Jogos',
  consolidated: 'Consolidação',
  social: 'Social',
}
const labelOf = (origin: string) => originLabels[origin] ?? origin

const fact = (over: Partial<LearnedFact> & Pick<LearnedFact, 'id' | 'fact'>): LearnedFact => ({
  subject: 'usuário',
  confidence: 0.8,
  updatedAt: 100,
  active: true,
  ...over,
})
const episode = (id: string, content: string, metadata?: string): EpisodicMemory => ({
  id,
  content,
  type: 'conversation',
  timestamp: 100,
  metadata,
})
const source = (over: Partial<MapSource> = {}): MapSource => ({
  facts: [],
  people: [],
  relationships: [],
  episodic: [],
  ...over,
})
const findNode = (map: { nodes: MapNode[] }, id: string): MapNode => {
  const node = map.nodes.find((candidate) => candidate.id === id)
  if (!node) throw new Error(`missing node ${id}`)
  return node
}

describe('provenance origin mapping', () => {
  it('derives fact origin from sourceTurnId and falls back to manual', () => {
    expect(originOf({ kind: 'fact', fact: fact({ id: 'a', fact: 'gosta de café', sourceTurnId: 'turn-42' }) })).toBe(
      'conversation',
    )
    expect(originOf({ kind: 'fact', fact: fact({ id: 'a', fact: 'gosta de café' }) })).toBe('manual')
    expect(originOf({ kind: 'fact', fact: fact({ id: 'a', fact: 'oi', sourceTurnId: '   ' }) })).toBe('manual')
  })

  it('derives episode origin from metadata.source and falls back to conversation', () => {
    expect(originOf({ kind: 'episode', memory: episode('e1', 'vi algo', '{"source":"vision"}') })).toBe('vision')
    expect(originOf({ kind: 'episode', memory: episode('e2', 'joguei', '{"source":"gamer"}') })).toBe('gamer')
    expect(originOf({ kind: 'episode', memory: episode('e3', 'resumo', '{"source":"memory:consolidation"}') })).toBe(
      'consolidated',
    )
    expect(originOf({ kind: 'episode', memory: episode('e4', 'conversa', '{"source":"chat"}') })).toBe('conversation')
  })

  it('handles missing, empty, invalid and unknown metadata without throwing or leaking raw text', () => {
    for (const metadata of [
      undefined,
      '',
      'not json',
      '[]',
      'null',
      '42',
      '{"source":3}',
      '{"other":"x"}',
      '{"source":"unknown"}',
    ]) {
      expect(originOf({ kind: 'episode', memory: episode('e', 'texto', metadata) })).toBe('conversation')
    }
    expect(originOf({ kind: 'episode', memory: episode('e', 'texto', '{"source":"  vision  "}') })).toBe('vision')
    expect(parseEpisodeSource('{"source":"gamer"}')).toBe('gamer')
    expect(parseEpisodeSource('{"source":"segredo-pessoal"}')).toBe('segredo-pessoal')
    expect(ORIGINS.map((origin) => LABEL_KEY[origin])).not.toContain('segredo-pessoal')
    expect(Object.values(originLabels)).not.toContain('segredo-pessoal')
  })

  it('treats people, branches and the root as social, and every origin has a semantic tone and label key', () => {
    expect(originOf({ kind: 'root' })).toBe('social')
    expect(originOf({ kind: 'branch', branch: 'you', shown: 1, total: 2 })).toBe('social')
    expect(originOf({ kind: 'person', name: 'Pedro', aliases: [], notes: [], facts: 0 })).toBe('social')
    for (const origin of ORIGINS) {
      expect(LABEL_KEY[origin]).toMatch(/^settings\.memory\.map\.provenance\.origin\./)
      expect(toneOf(origin)).toMatch(/^fill-/)
      expect(toneOf(origin)).not.toMatch(/#|rgb|hsl/i)
    }
  })
})

describe('provenance filters', () => {
  const src = source({
    facts: [
      fact({ id: 'cafe', fact: 'gosta de café expresso', sourceTurnId: 'turn-42', createdAt: 10, updatedAt: 20 }),
      fact({ id: 'rust', fact: 'trabalha com Rust', subject: 'João' }),
      fact({ id: 'old', fact: 'fuma cigarro', updatedAt: 5, active: false, supersededBy: 'quit' }),
      fact({ id: 'quit', fact: 'parou de fumar cigarro', updatedAt: 6 }),
    ],
    episodic: [
      episode('e1', 'vi um gato na tela', '{"source":"vision"}'),
      episode('e2', 'joguei Hades', '{"source":"gamer"}'),
      episode('e3', 'conversa do dia', '{"source":"chat"}'),
    ],
  })
  const map = buildMemoryMap(src, new Set([...DEFAULT_OPEN, 'subject:joao']), labels)

  it('matches nodes by origin and returns all nodes for "all"', () => {
    expect(matchesOrigin(map, 'all').size).toBe(map.nodes.length)
    const conversation = matchesOrigin(map, 'conversation')
    expect(conversation.has('fact:cafe')).toBe(true)
    expect(conversation.has('episode:e3')).toBe(true)
    expect(conversation.has('fact:quit')).toBe(false)
    expect(matchesOrigin(map, 'vision').has('episode:e1')).toBe(true)
    expect(matchesOrigin(map, 'gamer').has('episode:e2')).toBe(true)
    const manual = matchesOrigin(map, 'manual')
    expect(manual.has('fact:cafe')).toBe(false)
    expect(manual.has('fact:quit')).toBe(true)
    expect(matchesOrigin(map, 'social').has('root')).toBe(true)
  })

  it('searches accent-insensitively across labels, provenance metadata and origin labels', () => {
    const cafe = findNode(map, 'fact:cafe')
    const rust = findNode(map, 'fact:rust')
    const vision = findNode(map, 'episode:e1')
    expect(matchesQuery(cafe, 'cafe', labelOf)).toBe(true)
    expect(matchesQuery(cafe, 'CAFÉ', labelOf)).toBe(true)
    expect(matchesQuery(rust, 'joao', labelOf)).toBe(true)
    expect(matchesQuery(cafe, 'turn-42', labelOf)).toBe(true)
    expect(matchesQuery(cafe, 'conversa', labelOf)).toBe(true)
    expect(matchesQuery(vision, 'visao', labelOf)).toBe(true)
    expect(matchesQuery(vision, 'vision', labelOf)).toBe(true)
    expect(matchesQuery(cafe, 'jogos', labelOf)).toBe(false)
    expect(matchesQuery(cafe, '  ', labelOf)).toBe(true)
    expect(matchingIds(map, 'cafe', labelOf)).toEqual(new Set(['fact:cafe']))
    expect(matchingIds(map, '', labelOf).size).toBe(map.nodes.length)
  })

  it('handles an empty memory map without inventing nodes or matches', () => {
    const empty = buildMemoryMap(source(), DEFAULT_OPEN, labels)
    expect(empty.nodes.map((n) => n.id)).toEqual(['root', 'branch:you', 'branch:people', 'branch:moments'])
    expect(matchesOrigin(empty, 'all').size).toBe(4)
    expect(matchesOrigin(empty, 'manual').size).toBe(0)
    expect(matchingIds(empty, 'nada', labelOf).size).toBe(0)
    expect(replacementChain([], 'missing')).toEqual({ replaced: [], replacedBy: null, replacedById: undefined })
    expect(chainRelatedFacts([], 'missing')).toEqual([])
    expect(relatedNodes(empty, 'root', []).map((n) => n.id)).toEqual(['branch:you', 'branch:people', 'branch:moments'])
  })
})

describe('supersession chains, cycles and orphans', () => {
  const facts = [
    fact({ id: 'a', fact: 'mora em São Paulo', updatedAt: 1, active: false, supersededBy: 'b' }),
    fact({ id: 'b', fact: 'mora em Recife', updatedAt: 2, active: false, supersededBy: 'c' }),
    fact({ id: 'c', fact: 'mora em Natal', updatedAt: 3 }),
  ]

  it('reports replaced facts and the replacement target for a chain', () => {
    const middle = replacementChain(facts, 'b')
    expect(middle.replaced.map((f) => f.id)).toEqual(['a'])
    expect(middle.replacedBy?.id).toBe('c')
    expect(middle.replacedById).toBe('c')
    expect(replacementChain(facts, 'a').replaced).toEqual([])
    expect(replacementChain(facts, 'a').replacedBy?.id).toBe('b')
    expect(
      chainRelatedFacts(facts, 'b')
        .map((f) => f.id)
        .sort(),
    ).toEqual(['a', 'c'])
  })

  it('survives cycles and self-references without looping or duplicating nodes', () => {
    const cyclic = [
      fact({ id: 'x', fact: 'x', active: false, supersededBy: 'y' }),
      fact({ id: 'y', fact: 'y', active: false, supersededBy: 'x' }),
      fact({ id: 'self', fact: 'self', active: false, supersededBy: 'self' }),
    ]
    expect(replacementChain(cyclic, 'x').replacedBy?.id).toBe('y')
    expect(replacementChain(cyclic, 'self')).toEqual({ replaced: [], replacedBy: null, replacedById: undefined })
    expect(chainRelatedFacts(cyclic, 'x').map((f) => f.id)).toEqual(['y'])
    expect(chainRelatedFacts(cyclic, 'self')).toEqual([])
    const map = buildMemoryMap(source({ facts: cyclic }), DEFAULT_OPEN, labels)
    expect(
      map.edges
        .filter((e) => e.kind === 'replacement')
        .map((e) => e.id)
        .sort(),
    ).toEqual(['replaces:fact:x>fact:y', 'replaces:fact:y>fact:x'])
  })

  it('keeps orphan supersededBy targets out of edges and reports them as missing replacements', () => {
    const orphan = fact({ id: 'o', fact: 'órfã', active: false, supersededBy: 'gone' })
    const map = buildMemoryMap(source({ facts: [orphan] }), DEFAULT_OPEN, labels)
    expect(isSuperseded(orphan)).toBe(true)
    expect(replacementChain([orphan], 'o')).toEqual({ replaced: [], replacedBy: null, replacedById: 'gone' })
    expect(map.edges.filter((e) => e.kind === 'replacement')).toEqual([])
    expect(map.nodes.some((n) => n.id === 'fact:o')).toBe(true)
  })

  it('draws a labelled replacement edge only when both facts are visible and finds related nodes', () => {
    const map = buildMemoryMap(source({ facts }), DEFAULT_OPEN, labels)
    const edges = map.edges.filter((e) => e.kind === 'replacement')
    expect(edges).toHaveLength(2)
    expect(edges[0]).toMatchObject({ from: 'fact:a', to: 'fact:b', label: 'Substituído por', kind: 'replacement' })
    expect(findNode(map, 'fact:b').label).toBe('mora em Recife')
    expect(
      relatedNodes(map, 'fact:b', facts)
        .map((n) => n.id)
        .sort(),
    ).toEqual(['branch:you', 'fact:a', 'fact:c'])
  })
})
