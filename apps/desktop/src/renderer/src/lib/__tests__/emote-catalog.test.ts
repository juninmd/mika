import { describe, expect, it } from 'vitest'
import { SPRITE_ACTIONS } from '../../components/avatar/sprite-engine'
import { getReactionActionNames } from '../../components/live2d/live2d-expression'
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

  it('cada página cabe nas teclas 1 a 8 e nenhuma animação se repete', () => {
    for (const page of EMOTE_PAGES) expect(page.emotes).toHaveLength(8)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
