import { GAME_ACTIONS } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { SPRITE_ACTIONS } from '../../components/avatar/sprite-engine'
import { getReactionActionNames } from '../../components/live2d/live2d-expression'
import { EMOTE_BURSTS, FLAT_EMOTE_SCENES } from '../emote-bursts'
import { EMOTE_PAGES } from '../emote-catalog'

describe('catálogo da roda de animações', () => {
  const ids = EMOTE_PAGES.flatMap((page) => page.emotes.map((emote) => emote.id))

  // An emote missing from one table is a button that does nothing on that kind of avatar.
  it('toda animação da roda move os avatares que não têm rig VRM', () => {
    for (const id of ids) {
      expect(SPRITE_ACTIONS, id).toContain(id)
      expect(getReactionActionNames(id).length, id).toBeGreaterThan(0)
    }
  })

  // The bounce alone looks the same for all of them: without scenery, "Balões" shows no balloon.
  it('toda animação com objeto mostra algo na tela mesmo no avatar que é só uma imagem', () => {
    const withProps = EMOTE_PAGES.filter(({ id }) => id !== 'dances' && id !== 'gestures')
    const bare = withProps
      .flatMap((page) => page.emotes.map(({ id }) => id))
      .filter((id) => !(EMOTE_BURSTS[id] ?? FLAT_EMOTE_SCENES[id]))
    expect(bare).toEqual([])
  })

  // The avatar knows the game, but nobody can click it.
  it('todo jogo que ela sabe jogar está na roda', () => {
    expect(ids).toEqual(expect.arrayContaining([...GAME_ACTIONS]))
  })

  it('cada página cabe nas teclas 1 a 8 e nenhuma animação se repete', () => {
    for (const page of EMOTE_PAGES) {
      expect(page.emotes.length, page.id).toBeGreaterThan(0)
      expect(page.emotes.length, page.id).toBeLessThanOrEqual(8)
    }
    expect(new Set(ids).size).toBe(ids.length)
  })
})
