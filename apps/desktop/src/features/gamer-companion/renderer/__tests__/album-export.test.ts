import { describe, expect, it } from 'vitest'
import { type AlbumMoment, albumToMarkdown, pickableEvents } from '../album-export'

const moment = (over: Partial<AlbumMoment> = {}): AlbumMoment => ({
  id: 'm1',
  gameName: 'Hollow Knight',
  kind: 'achievement',
  description: 'Derrotou a Hornet',
  happenedAt: '2026-12-20T21:00:00.000Z',
  caption: '',
  createdAt: '2026-12-20T21:05:00.000Z',
  ...over,
})

describe('pickableEvents', () => {
  const sessions = [
    {
      id: 's2',
      gameName: 'Hades',
      events: [{ timestamp: '2026-12-22T10:00:00.000Z', type: 'death', description: 'Morreu pro Meg' }],
    },
    {
      id: 's1',
      gameName: 'Hollow Knight',
      events: [
        { timestamp: '2026-12-20T21:00:00.000Z', type: 'achievement', description: 'Derrotou a Hornet' },
        { timestamp: '2026-12-20T21:10:00.000Z', type: 'exploration', description: '   ' },
      ],
    },
  ]

  it('offers the newest events with their session and index, skipping ones already in the album and blank ones', () => {
    expect(pickableEvents(sessions, [moment()], 10)).toEqual([
      {
        sessionId: 's2',
        index: 0,
        gameName: 'Hades',
        kind: 'death',
        description: 'Morreu pro Meg',
        timestamp: '2026-12-22T10:00:00.000Z',
      },
    ])
  })

  it('stops at the limit', () => {
    expect(pickableEvents(sessions, [], 1)).toHaveLength(1)
  })
})

describe('albumToMarkdown', () => {
  it('writes one section per card and quotes the caption only when there is one', () => {
    const md = albumToMarkdown(
      [moment({ caption: 'Que parry!' }), moment({ id: 'm2', gameName: 'Hades', kind: 'x' })],
      {
        title: 'Álbum',
        kind: (k) => (k === 'achievement' ? 'Conquista' : k),
        date: (iso) => iso.slice(0, 10),
      },
    )
    expect(md).toBe(
      '# Álbum\n\n## Hollow Knight · 2026-12-20\n\n**Conquista:** Derrotou a Hornet\n\n> Que parry!\n\n## Hades · 2026-12-20\n\n**x:** Derrotou a Hornet\n',
    )
  })
})
