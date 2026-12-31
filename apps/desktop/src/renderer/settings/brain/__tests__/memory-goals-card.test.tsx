// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemoryGoalsCard } from '../memory-goals-card'
import type { GoalEntry } from '../memory-types'
import { useMemoryConsole } from '../use-memory-console'

const { executeTool } = vi.hoisted(() => ({ executeTool: vi.fn() }))
vi.mock('../../../src/lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { executeTool } }),
}))

const goals: GoalEntry[] = [
  { id: 'g1', description: 'ser mais direta', priority: 8, created_at: 1 },
  { id: 'g2', description: 'usar menos jargão', priority: 5, created_at: 2 },
]

function renderCard(overrides: Partial<Parameters<typeof MemoryGoalsCard>[0]> = {}) {
  const props = {
    goals,
    newGoal: '',
    onNewGoalChange: vi.fn(),
    onAdd: vi.fn(),
    onDelete: vi.fn(),
    busy: false,
    writeBlocked: false,
    ...overrides,
  }
  render(<MemoryGoalsCard {...props} />)
  return props
}

describe('metas da Mika no painel de memória', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterEach(() => {
    cleanup()
    executeTool.mockReset()
  })

  it('lista as metas com a prioridade e apaga pelo id', () => {
    const props = renderCard()
    expect(screen.getAllByTestId('memory-goal')).toHaveLength(2)
    expect(screen.getByText('ser mais direta')).toBeTruthy()
    expect(screen.getByText('Prioridade 8')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Apagar meta: usar menos jargão'))
    expect(props.onDelete).toHaveBeenCalledWith('g2')
  })

  it('explica quando não há metas e só habilita adicionar com texto', () => {
    renderCard({ goals: [] })
    expect(screen.getByTestId('memory-goals-empty')).toBeTruthy()
    const button = screen.getByRole('button', { name: 'Adicionar meta' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    cleanup()

    renderCard({ newGoal: 'melhorar as respostas' })
    expect((screen.getByRole('button', { name: 'Adicionar meta' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('trava a criação quando o modo passageiro bloqueia escrita', () => {
    renderCard({ newGoal: 'melhorar as respostas', writeBlocked: true })
    expect((screen.getByRole('button', { name: 'Adicionar meta' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('limita o campo a 160 caracteres', () => {
    const props = renderCard({ newGoal: 'x' })
    const field = screen.getByPlaceholderText('Ex.: usar menos jargão')
    const long = 'a'.repeat(200)
    fireEvent.change(field, { target: { value: long } })
    expect(props.onNewGoalChange).toHaveBeenCalledWith('a'.repeat(160))
  })

  it('carrega as metas do snapshot e envia add_goal e delete_goal pelo console real', async () => {
    const stored: GoalEntry[] = [...goals]
    executeTool.mockImplementation(async (_name: string, args: Record<string, unknown>) => {
      if (args.action === 'snapshot') return { success: true, data: { episodic: [], goals: [...stored] } }
      if (args.action === 'add_goal') {
        stored.push({ id: 'g3', description: String(args.description), priority: 5 })
        return { success: true, data: { goals: [...stored] } }
      }
      if (args.action === 'delete_goal') {
        const index = stored.findIndex((goal) => goal.id === args.id)
        if (index >= 0) stored.splice(index, 1)
        return { success: true, data: { id: args.id, deleted: true } }
      }
      return { success: false, error: 'unexpected' }
    })
    const { result } = renderHook(() => useMemoryConsole())
    await act(async () => {})
    expect(result.current.goals.map((goal) => goal.id)).toEqual(['g1', 'g2'])

    act(() => result.current.setNewGoal('nova meta'))
    await act(async () => {
      await result.current.addGoal()
    })
    expect(executeTool).toHaveBeenCalledWith('memory_console', { action: 'add_goal', description: 'nova meta' })
    expect(result.current.newGoal).toBe('')
    expect(result.current.goals.map((goal) => goal.description)).toEqual([
      'ser mais direta',
      'usar menos jargão',
      'nova meta',
    ])

    await act(async () => {
      await result.current.deleteGoal('g2')
    })
    expect(executeTool).toHaveBeenCalledWith('memory_console', { action: 'delete_goal', id: 'g2' })
    expect(result.current.goals.map((goal) => goal.id)).toEqual(['g1', 'g3'])
  })
})
