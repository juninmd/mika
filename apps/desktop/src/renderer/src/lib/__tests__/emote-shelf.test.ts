import { describe, expect, it } from 'vitest'
import type { EmoteId } from '../emote-catalog'
import { EMPTY_SHELF, parseShelf, pushRecent, searchEmotes, shelfEmotes, toggleFavorite } from '../emote-shelf'

const ids = (emotes: readonly { id: string }[] | null) => emotes?.map((emote) => emote.id)
const eight: EmoteId[] = ['dab', 'floss', 'robot', 'disco', 'groove', 'wave', 'heart', 'laugh']

describe('prateleira de animações', () => {
  it('favoritas vêm primeiro e na ordem escolhida; recentes completam sem repetir', () => {
    const shelf = { favorites: ['pie', 'dab'], recents: ['dab', 'toast', 'floss'] } satisfies ReturnType<
      typeof parseShelf
    >
    expect(ids(shelfEmotes(shelf))).toEqual(['pie', 'dab', 'toast', 'floss'])
  })

  it('a página nunca passa das oito fatias e recentes cedem lugar às favoritas', () => {
    expect(ids(shelfEmotes({ favorites: eight, recents: ['pie'] }))).toEqual(eight)
  })

  it('repetir uma animação a traz para a frente em vez de duplicar', () => {
    const shelf = pushRecent(pushRecent(pushRecent(EMPTY_SHELF, 'dab'), 'pie'), 'dab')
    expect(shelf.recents).toEqual(['dab', 'pie'])
  })

  it('a nona favorita é recusada sem derrubar nenhuma das escolhidas', () => {
    const full = { favorites: eight, recents: [] }
    expect(toggleFavorite(full, 'pie')).toBeNull()
    expect(toggleFavorite(full, 'dab')?.favorites).toEqual(eight.slice(1))
  })

  it.each([null, '', '{quebrado', '[]', '{"favorites":"dab"}', 'null'])(
    'armazenamento estragado (%s) vira prateleira vazia',
    (raw) => {
      expect(parseShelf(raw)).toEqual(EMPTY_SHELF)
    },
  )

  it('animação que saiu do catálogo ou repetida some da prateleira salva', () => {
    expect(parseShelf('{"favorites":["dab","extinta","dab",7],"recents":["pie"]}')).toEqual({
      favorites: ['dab'],
      recents: ['pie'],
    })
  })
})

describe('busca de animações', () => {
  const pt: Record<string, string> = {
    'shell.emotes.balloons': 'Balões',
    'shell.emotes.waterBalloon': 'Balão d’água',
    'shell.emotes.page.party': 'Festa',
    'shell.emotes.lightning': 'Trovão',
  }
  const t = (key: string) => pt[key] ?? key

  it('ignora acento e caixa', () => {
    expect(ids(searchEmotes('TROVAO', t))).toEqual(['lightning-call'])
  })

  it('nome da página traz as animações dela', () => {
    expect(ids(searchEmotes('festa', t))).toContain('confetti-cannon')
    expect(searchEmotes('festa', t)).toHaveLength(8)
  })

  it('jogo é achado pelo próprio nome e pelo gênero', () => {
    expect(ids(searchEmotes('san andreas', t))).toEqual(['game-gta-san-andreas'])
    expect(ids(searchEmotes('shell.emotes.page.gameShooters', t))).toContain('game-counter-strike')
  })

  it('só espaço não é busca e texto sem par não acha nada', () => {
    expect(searchEmotes('   ', t)).toBeNull()
    expect(searchEmotes('zzz', t)).toEqual([])
  })
})
