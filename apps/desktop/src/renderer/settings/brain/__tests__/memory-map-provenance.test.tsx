// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildMemoryMap, DEFAULT_OPEN, type MapNode, type MapSource, type MemoryMap } from '../memory-map'
import { MemoryMapCard } from '../memory-map-card'
import { MemoryMapDetail } from '../memory-map-detail'
import type { EpisodicMemory, LearnedFact } from '../memory-types'

const labels = {
  root: 'Memória',
  you: 'Sobre você',
  people: 'Pessoas',
  moments: 'Momentos',
  replacedBy: 'Substituído por',
}
const empty: MapSource = { facts: [], people: [], relationships: [], episodic: [] }
const fact = (over: Partial<LearnedFact> & Pick<LearnedFact, 'id' | 'fact'>): LearnedFact => ({
  subject: 'usuário',
  confidence: 0.8,
  updatedAt: 100,
  active: true,
  ...over,
})
const episode = (id: string, content: string): EpisodicMemory => ({
  id,
  content,
  type: 'conversation',
  timestamp: 100,
  metadata: '{"source":"chat"}',
})
const date = (ts: number) => `dia ${ts}`
const findNode = (map: MemoryMap, id: string): MapNode => {
  const node = map.nodes.find((candidate) => candidate.id === id)
  if (!node) throw new Error(`missing node ${id}`)
  return node
}

describe('memory map provenance UI', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterEach(() => cleanup())

  it('explains an empty memory map and renders no graph or provenance bar', () => {
    render(<MemoryMapCard source={empty} />)
    expect(screen.getByText('Nada para mapear ainda')).toBeTruthy()
    expect(screen.queryByTestId('memory-map-canvas')).toBeNull()
    expect(screen.queryByTestId('memory-map-provenance')).toBeNull()
  })

  it('shows provenance detail and routes fact forget through explicit confirmation', () => {
    const facts = [fact({ id: 'a', fact: 'gosta de café', sourceTurnId: 'turn-7', createdAt: 50, updatedAt: 100 })]
    const map = buildMemoryMap({ ...empty, facts }, DEFAULT_OPEN, labels)
    const node = findNode(map, 'fact:a')
    const onDeleteFact = vi.fn()
    const onSelect = vi.fn()
    render(
      <MemoryMapDetail
        node={node}
        map={map}
        allFacts={facts}
        formatDate={date}
        onSelect={onSelect}
        onDeleteFact={onDeleteFact}
        onDeleteEpisode={vi.fn()}
        onForgetPerson={vi.fn()}
      />,
    )
    expect(screen.getByText('Origem: Conversa')).toBeTruthy()
    expect(screen.getByText('Ativo')).toBeTruthy()
    expect(screen.getByText('Confiança: 80%')).toBeTruthy()
    expect(screen.getByText('Turno: turn-7')).toBeTruthy()
    expect(screen.getByText('Criado em dia 50')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Apagar fato/ }))
    expect(onDeleteFact).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onDeleteFact).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Apagar fato/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    expect(onDeleteFact).toHaveBeenCalledWith('a')
  })

  it('closes an armed delete confirmation when the selected node changes', () => {
    const facts = [fact({ id: 'a', fact: 'gosta de café' }), fact({ id: 'b', fact: 'trabalha com Rust' })]
    const map = buildMemoryMap({ ...empty, facts }, DEFAULT_OPEN, labels)
    const onDeleteFact = vi.fn()
    const { rerender } = render(
      <MemoryMapDetail
        node={findNode(map, 'fact:a')}
        map={map}
        allFacts={facts}
        formatDate={date}
        onSelect={vi.fn()}
        onDeleteFact={onDeleteFact}
        onDeleteEpisode={vi.fn()}
        onForgetPerson={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Apagar fato/ }))
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy()
    rerender(
      <MemoryMapDetail
        node={findNode(map, 'fact:b')}
        map={map}
        allFacts={facts}
        formatDate={date}
        onSelect={vi.fn()}
        onDeleteFact={onDeleteFact}
        onDeleteEpisode={vi.fn()}
        onForgetPerson={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull()
    expect(onDeleteFact).not.toHaveBeenCalled()
  })

  it('hides forget person for a subject-only node without a catalog record', () => {
    const facts = [fact({ id: 'm1', fact: 'toca violão', subject: 'Marina' })]
    const map = buildMemoryMap({ ...empty, facts }, DEFAULT_OPEN, labels)
    const node = findNode(map, 'subject:marina')
    expect(node.data).toMatchObject({ kind: 'person', personRecordId: undefined })
    render(
      <MemoryMapDetail
        node={node}
        map={map}
        allFacts={facts}
        formatDate={date}
        onSelect={vi.fn()}
        onDeleteFact={vi.fn()}
        onDeleteEpisode={vi.fn()}
        onForgetPerson={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /Esquecer pessoa/ })).toBeNull()
  })

  it('keeps the graph reachable when only superseded facts exist', () => {
    const superseded = [fact({ id: 'old', fact: 'fuma cigarro', active: false, supersededBy: 'gone' })]
    render(<MemoryMapCard source={empty} superseded={superseded} />)
    expect(screen.queryByText('Nada para mapear ainda')).toBeNull()
    const toggle = screen.getByRole('switch', { name: 'Mostrar substituídos' })
    expect((toggle as HTMLInputElement).disabled).toBe(false)
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: /fuma cigarro/ })).toBeTruthy()
  })

  it('shows the replacement chain, superseded state and clickable related nodes', () => {
    const facts = [
      fact({ id: 'old', fact: 'fuma cigarro', updatedAt: 10, active: false, supersededBy: 'new' }),
      fact({ id: 'new', fact: 'parou de fumar cigarro', updatedAt: 20 }),
    ]
    const map = buildMemoryMap({ ...empty, facts }, DEFAULT_OPEN, labels)
    const oldNode = findNode(map, 'fact:old')
    const onSelect = vi.fn()
    render(
      <MemoryMapDetail
        node={oldNode}
        map={map}
        allFacts={facts}
        formatDate={date}
        onSelect={onSelect}
        onDeleteFact={vi.fn()}
        onDeleteEpisode={vi.fn()}
        onForgetPerson={vi.fn()}
      />,
    )
    expect(screen.getByText('Substituído')).toBeTruthy()
    expect(screen.getByTestId('provenance-replaced-by').textContent).toContain(
      'Substituído por: parou de fumar cigarro',
    )
    const related = screen.getByTestId('memory-map-provenance-related')
    expect(related.textContent).toContain('parou de fumar cigarro')
    fireEvent.click(within(related).getByRole('button', { name: 'parou de fumar cigarro' }))
    expect(onSelect).toHaveBeenCalledWith('fact:new')
  })

  it('guards episode and person forget actions behind confirmation', () => {
    const episodes = [episode('e1', 'conversa guardada')]
    const map = buildMemoryMap(
      {
        ...empty,
        episodic: episodes,
        people: [{ id: 'p1', primaryName: 'Pedro', aliases: [], type: 'friend', notes: [] }],
      },
      new Set([...DEFAULT_OPEN, 'person:p1']),
      labels,
    )
    const onDeleteEpisode = vi.fn()
    const onForgetPerson = vi.fn()
    const { rerender } = render(
      <MemoryMapDetail
        node={findNode(map, 'episode:e1')}
        map={map}
        allFacts={[]}
        formatDate={date}
        onSelect={vi.fn()}
        onDeleteFact={vi.fn()}
        onDeleteEpisode={onDeleteEpisode}
        onForgetPerson={onForgetPerson}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Apagar momento/ }))
    expect(onDeleteEpisode).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    expect(onDeleteEpisode).toHaveBeenCalledWith('e1')

    rerender(
      <MemoryMapDetail
        node={findNode(map, 'person:p1')}
        map={map}
        allFacts={[]}
        formatDate={date}
        onSelect={vi.fn()}
        onDeleteFact={vi.fn()}
        onDeleteEpisode={onDeleteEpisode}
        onForgetPerson={onForgetPerson}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Esquecer pessoa/ }))
    expect(onForgetPerson).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Esquecer' }))
    expect(onForgetPerson).toHaveBeenCalledWith('Pedro')
  })
})
