import { describe, expect, it, vi } from 'vitest'
import type { ElectronShellApi } from '../../../../shared/electron-api-types'
import { loadRecallSources } from '../command-palette-recall-loader'

function api(overrides: {
  searchSessions?: () => Promise<unknown>
  executeTool?: (...args: unknown[]) => Promise<unknown>
  pluginRpc?: (request: unknown) => Promise<unknown>
}): ElectronShellApi {
  return {
    runtime: {
      searchChatSessions: overrides.searchSessions ?? (async () => ({ messages: [] })),
      executeTool: overrides.executeTool ?? (async () => ({ success: false })),
    },
    shell: {
      pluginRpc: overrides.pluginRpc ?? (async () => ({ success: false })),
    },
  } as unknown as ElectronShellApi
}

describe('loadRecallSources', () => {
  it('loads conversations from every session, episodic memories and people in one pass', async () => {
    const executeTool = vi.fn(async () => ({
      success: true,
      data: { memories: [{ id: 'm1', content: 'User: Elden Ring', type: 'conversation', timestamp: 20 }] },
    }))
    const sources = await loadRecallSources(
      api({
        searchSessions: async () => ({
          messages: [
            {
              id: 'u1',
              role: 'user',
              content: 'Elden Ring hoje',
              timestamp: 10,
              sessionId: 's1',
              sessionTitle: 'Malenia',
            },
            { id: 't1', role: 'tool', content: '{}', timestamp: 11, sessionId: 's1', sessionTitle: 'Malenia' },
          ],
        }),
        executeTool,
        pluginRpc: async () => ({
          success: true,
          data: {
            success: true,
            data: [{ id: 'p1', primaryName: 'Bruno', type: 'real_person', relationToUser: 'irmão', lastSeenAt: 30 }],
          },
        }),
      }),
    )
    expect(sources.conversations).toEqual([
      {
        id: 'u1',
        role: 'user',
        content: 'Elden Ring hoje',
        timestamp: 10,
        sessionId: 's1',
        sessionTitle: 'Malenia',
      },
    ])
    expect(sources.memories).toEqual([{ id: 'm1', content: 'User: Elden Ring', type: 'conversation', timestamp: 20 }])
    expect(sources.people).toEqual([
      { id: 'p1', primaryName: 'Bruno', type: 'real_person', relationToUser: 'irmão', lastSeenAt: 30 },
    ])
    expect(executeTool).toHaveBeenCalledWith('list_memories', { limit: 50 }, 'background')
  })

  it('isolates a failing source so the others still show up', async () => {
    const historyError = vi.fn(async () => {
      throw new Error('history down')
    })
    const sources = await loadRecallSources(
      api({
        searchSessions: historyError,
        executeTool: async () => ({
          success: true,
          data: { memories: [{ id: 'm1', content: 'Bruno gosta de café', timestamp: 20 }] },
        }),
        pluginRpc: async () => ({ success: false, error: { code: 'handler-failed', message: 'nope' } }),
      }),
    )
    expect(historyError).toHaveBeenCalledOnce()
    expect(sources.conversations).toEqual([])
    expect(sources.memories).toHaveLength(1)
    expect(sources.people).toEqual([])
  })

  it('ignores malformed rows instead of showing blank results', async () => {
    const sources = await loadRecallSources(
      api({
        searchSessions: async () => ({
          messages: [{ id: 'empty', role: 'user', content: '   ', timestamp: 1, sessionId: 's1', sessionTitle: 'x' }],
        }),
        executeTool: async () => ({ success: true, data: { memories: [{ id: 'bad', content: '', timestamp: 1 }] } }),
        pluginRpc: async () => ({
          success: true,
          data: { success: true, data: [{ primaryName: '' }, { primaryName: 'Ana', type: 'real_person' }] },
        }),
      }),
    )
    expect(sources).toEqual({
      conversations: [],
      memories: [],
      people: [
        {
          id: undefined,
          primaryName: 'Ana',
          type: 'real_person',
          bio: undefined,
          origin: undefined,
          relationToUser: undefined,
          lastSeenAt: undefined,
        },
      ],
    })
  })
})
